#!/usr/bin/env python3
"""Atualiza as métricas oficiais do Artificial Analysis nas 35 cartas de modelos do baralho.

Mantém estáveis id, grupo, letra e releaseSlug (identidade do modelo) das 35 cartas.
Atualiza apenas os valores/modo/variante da configuração atual do mesmo releaseSlug na AA.
Se o site estiver indisponível ou com payload inesperado, aborta SEM tocar em cards.json.
"""
import json
import os
import re
import subprocess
import sys
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CARDS_PATH = os.path.join(ROOT, 'src', 'data', 'cards.json')
AA_URL = 'https://artificialanalysis.ai/leaderboards/models'
UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'


def fetch_html(url):
    r = subprocess.run(
        ['curl', '-skL', '--max-time', '45', '-A', UA, url],
        capture_output=True, text=True,
    )
    html = r.stdout
    if len(html) < 100000 or 'self.__next_f.push' not in html:
        raise RuntimeError(f'Resposta inesperada da AA (len={len(html)}). Abortando sem alterar dados.')
    return html


def decode_rsc(html):
    scripts = re.findall(r'<script[^>]*>(.*?)</script>', html, flags=re.S)
    chunks = []
    for s in scripts:
        if 'self.__next_f.push' not in s:
            continue
        m = re.search(r'self\.__next_f\.push\((.*)\)\s*$', s.strip(), flags=re.S)
        if m:
            try:
                arr = json.loads(m.group(1))
                if isinstance(arr, list) and len(arr) > 1 and isinstance(arr[1], str):
                    chunks.append(arr[1])
            except Exception:
                pass
    return ''.join(chunks)


def extract_models(rsc):
    dec = json.JSONDecoder()
    byid = {}
    for m in re.finditer(r'\{"id":"[0-9a-f-]{36}","release":', rsc):
        try:
            obj, _ = dec.raw_decode(rsc[m.start():])
            if isinstance(obj, dict) and 'intelligenceIndex' in obj:
                byid[obj['id']] = obj
        except Exception:
            continue
    return list(byid.values())


def has_all5(o):
    return (
        o.get('intelligenceIndex') is not None
        and o.get('outputSpeed') is not None
        and o.get('price1mOutputTokens') is not None
        and o.get('timeToFirstToken') is not None
        and o.get('omniscience') is not None
    )


def mode_from_name(fullname):
    m = re.search(r'\(([^)]+)\)\s*$', fullname)
    if not m:
        return 'Padrão'
    inner = m.group(1).replace(', Default Fallback', '').strip()
    return inner or 'Padrão'


def best_variant_for_slug(objs, slug):
    cands = [o for o in objs if not o.get('deprecated') and o.get('release', {}).get('slug') == slug and has_all5(o)]
    if not cands:
        return None
    return max(cands, key=lambda o: o['intelligenceIndex'])


def main():
    dry_run = '--dry-run' in sys.argv
    data = json.load(open(CARDS_PATH, encoding='utf-8'))
    html = fetch_html(AA_URL)
    objs = extract_models(decode_rsc(html))
    if len(objs) < 60:
        raise RuntimeError(f'Poucos objetos extraídos da AA ({len(objs)}). Abortando sem alterar dados.')

    today = datetime.now(timezone.utc).strftime('%Y-%m-%d')
    changed = 0
    unchanged_missing = []
    for c in data['cards']:
        if c['isTrunfo']:
            continue
        best = best_variant_for_slug(objs, c.get('releaseSlug'))
        if not best:
            unchanged_missing.append(f"{c['name']} ({c.get('releaseSlug')})")
            continue
        new_vals = {
            'intel': round(best['intelligenceIndex'], 1),
            'speed': round(best['outputSpeed']),
            'price': round(best['price1mOutputTokens'], 2),
            'latency': round(best['timeToFirstToken'], 1),
            'omn': round(best['omniscience'], 1),
        }
        new_mode = mode_from_name(best['name'])
        if c['values'] != new_vals or c.get('mode') != new_mode:
            diffs = [f"{k}: {c['values'].get(k)}→{new_vals[k]}" for k in new_vals if c['values'].get(k) != new_vals[k]]
            print(f"[ATUALIZADO] {c['name']}: " + ', '.join(diffs) + f" (modo {c.get('mode')}→{new_mode})")
            c['values'] = new_vals
            c['fullName'] = best['name']
            c['mode'] = new_mode
            c['version'] = new_mode
            c['creatorColor'] = best.get('modelCreatorColor') or c.get('creatorColor')
            c['isOpenWeights'] = bool(best.get('isOpenWeights'))
            c['parameters'] = best.get('parameters')
            changed += 1

    # Also report top new models not in deck (informational only)
    in_slugs = {c.get('releaseSlug') for c in data['cards'] if not c['isTrunfo']}
    best_by_rel = {}
    for o in objs:
        if o.get('deprecated') or not has_all5(o):
            continue
        slug = o['release']['slug']
        if slug not in best_by_rel or o['intelligenceIndex'] > best_by_rel[slug]['intelligenceIndex']:
            best_by_rel[slug] = o
    top_now = sorted(best_by_rel.values(), key=lambda o: o['intelligenceIndex'], reverse=True)[:15]
    newcomers = [o['name'] for o in top_now if o['release']['slug'] not in in_slugs]
    if newcomers:
        print('[INFO] Novos modelos fortes fora do baralho atual (mantido estável):', ', '.join(newcomers))
    if unchanged_missing:
        print('[INFO] Sem 5 métricas completas agora (mantidos últimos valores):', ', '.join(unchanged_missing))

    print(f'Resumo: {changed} carta(s) com métricas atualizadas.')

    if not dry_run:
        stamp = f'Última verificação/atualização automática dos dados do AA: **{today}** (UTC).'
        note = f'35 modelos de IA do leaderboard do Artificial Analysis (atualizado automaticamente via scripts/update_aa_data.py; última verificação {today}).'
        data['meta']['note'] = note
        with open(CARDS_PATH, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
            f.flush()
        readme_path = os.path.join(ROOT, 'README.md')
        readme = open(readme_path, encoding='utf-8').read()
        readme = re.sub(r'\*Última verificação/atualização automática dos dados do AA:.*?\*', f'*{stamp}*', readme)
        with open(readme_path, 'w', encoding='utf-8') as f:
            f.write(readme)


if __name__ == '__main__':
    main()
