# Token Trunfo: Duelo de Modelos de IA

> 🎮 **Jogar online (GitHub Pages):** https://neylemkeunesp.github.io/token-trunfo/

Jogo de cartas web estilo Super Trunfo (com nome, identidade e regras próprias) sobre **modelos de IA**, usando **métricas oficiais e reais do [Artificial Analysis](https://artificialanalysis.ai/leaderboards/models)**.

Por padrão, **o Jogador 1 é humano (você)** — e **começa a partida** — e os assentos 2 a 4 são **IAs 🤖** que jogam sozinhas. Na montagem da mesa você alterna qualquer assento entre 🤖 IA e 👤 Humano para jogar com amigos e família no modo passa-e-joga (com tela de privacidade e verso de carta quando há mais de um humano).

## O baralho e as métricas

- **36 cartas = 35 modelos de IA + 1 TRUNFO lendário (`1D AGI`)**, em **9 grupos × letras A–D**.
  - Distribuição inicial igual para todos: **18 / 18** (2 jogadores), **12 / 12 / 12** (3) ou **9 / 9 / 9 / 9** (4). Vence quem ficar com todas as **36 cartas**.
- **Um modelo por carta**: para evitar 5 cartas quase iguais do mesmo modelo, escolhemos **uma única configuração por família de modelo** — a de **maior Intelligence Index** do leaderboard que tenha as 5 métricas publicadas (modo exibido no rodapé da carta: ex. `Max`, `High`, `Padrão`).
- **Logotipos oficiais dos laboratórios** (arquivos servidos pelo próprio Artificial Analysis, como OpenAI, Anthropic, Google, DeepSeek, Meta, Mistral, Alibaba etc.) em fundo branco nítido, faixa superior na **cor oficial do laboratório** e selo de **Pesos abertos** quando o modelo tem pesos abertos (`isOpenWeights`).
  - O **TRUNFO (`AGI`)** tem emblema próprio dourado e representa a "Inteligência Geral Artificial" hipotética — os números ilustrativos dele só aparecem para exibição, pois a força dele vem da regra do TRUNFO.

### Os 5 atributos (direções ▲ / ▼)

| Ícone | Atributo | Direção | Métrica no Artificial Analysis | Unidade |
|---|---|---|---|---|
| 🧠 | **Inteligência AA** | ▲ maior melhor | `intelligenceIndex` (Artificial Analysis Intelligence Index) | `pts` |
| ⚡ | **Velocidade** | ▲ maior melhor | `outputSpeed` (tokens de saída por segundo) | `tok/s` |
| 💰 | **Preço de saída** | ▼ **menor melhor** | `price1mOutputTokens` (custo por 1M tokens de saída) | `US$/M` |
| ⏱️ | **Latência (1ª resp.)** | ▼ **menor melhor** | tempo até a primeira resposta (`timeToFirstToken` / first answer token) | `s` |
| 🎯 | **Omnisciência AA** | ▲ maior melhor | `omniscience` (índice de precisão factual / resistência a alucinações do AA — **pode ser negativo**) | `pts` |

Essa combinação deixa o jogo muito estratégico: modelos frontier caríssimos (ex.: GPT-6.3 Astra a US$ 40/1M) ganham em inteligência, mas são fracos em preço, velocidade e latência frente a modelos ágeis e baratos. E com o **Overclock** dá para virar o jogo invertendo o sinal!

## Regras principais

1. **TRUNFO (`1D AGI`)**: vence automaticamente cartas **B, C e D**. Perde apenas para cartas com letra **A**. Se houver carta A junto com o TRUNFO, o TRUNFO é bloqueado e a disputa ocorre entre as cartas A.
2. **Empate**: as cartas vão para o monte de disputa e só os empatados desempatam com outro atributo. Quem empatou e ficou sem cartas reutiliza a última carta jogada (sem duplicar cartas). O desempate começa por quem estava na vez (se empatado) ou pelo próximo empatado no sentido horário.
3. **Modo Overclock** (opcional, marcável na montagem): 1x por jogador na partida, inverte ▲/▼ **do atributo escolhido** só naquela rodada. A IA também usa Overclock de forma estratégica quando uma carta fraca tem atributo que vence invertido (e nunca desperdiça Overclock no TRUNFO).
4. **Sem "cola" visual**: a escolha de atributo não mostra barra de força estimada — você decide com base no conhecimento dos modelos. Na revelação, posições e barras comparativas ajudam a ler o resultado depois que os números já estão abertos.

## Interface e responsividade

- **Tema escuro tech** azul-noite/ciano por padrão, com botão para alternar para **tema claro** (preferência salva em `localStorage`).
- Ícones vetoriais SVG próprios, faixa na cor do laboratório, carta TRUNFO dourada com raios e selo, verso de carta próprio (`TT`) na privacidade.
- **Responsivo**: cartas da revelação em grade 2×2 compacta em telas pequenas (com botão **Ver todos** para expandir atributos), botões grandes para toque, sem rolagem horizontal.

## Como rodar localmente

```bash
cd /home/lemke/token-trunfo
npm install
npm run dev -- --port 5175
npm test           # 18 testes do motor, dados e IA
npm run build      # gera dist/ estático
npm run analyze    # análise estática NxN e simulação de balanceamento
```

## Atualização automática dos dados

- As 35 **identidades de modelo** são fixas no baralho (para ninguém perder carta no meio da partida), mas as **métricas são atualizadas periodicamente** a partir da tabela do Artificial Analysis.
- O workflow **Atualizar dados do AA** (`.github/workflows/update-data.yml`) roda automaticamente **toda segunda-feira às 08h de Brasília (11h UTC)** e também aceita execução manual em *Actions → Atualizar dados do AA → Run workflow* (ou localmente com `npm run update:data`).
- A rotina só faz commit e publica no GitHub Pages se houver mudança nos números **e** todos os testes (`npm test`) passarem. Partidas já em andamento salvas no navegador não são alteradas (elas já guardam as cartas distribuídas).
- Se a AA alterar o layout do site ou bloquear o acesso da nuvem, o script aborta com segurança sem sobrescrever `cards.json`.

## Dados, fontes e balanceamento

*Última verificação/atualização automática dos dados do AA: **2026-12-31** (UTC).*

- **Fonte dos dados**: tabela pública de leaderboards de modelos da **Artificial Analysis** (`https://artificialanalysis.ai/leaderboards/models`), extraída em **31/12/2026** diretamente do payload estruturado da página (sem valores inventados para os 35 modelos). Data e versões do benchmark mudam com o tempo — os valores congelados nesta versão são um retrato fiel daquela data.
- **Balanceamento deste baralho** (`scripts/analyze.py`, 2.000 simulações com 4 jogadores):
  - Média de **~88 rodadas** em partidas com escolha estratégica, **0 timeouts em 2.000 jogos** (limite 600 rodadas).
  - Taxa de vitória por posição bem equilibrada (**22,2% / 25,2% / 25,4% / 27,2%**).
  - Alguns pares apresentam dominância nos 5 atributos por características reais de modelos pequenos vs. caros — é a parte tática de escolher o atributo certo (e guardar o Overclock).
- **Marcas e créditos**: os logotipos pertencem às respectivas empresas (OpenAI, Anthropic, Google, DeepSeek etc.) e foram obtidos do diretório público de ícones do Artificial Analysis (`/img/logos/...`), com referências completas em `LOGO_CREDITS.md` e no menu **Fontes de dados e marcas** do próprio jogo. A carta `AGI` é fictícia (emblema vetorial próprio). Projeto independente de fãs, sem vínculo oficial com a Artificial Analysis nem com os laboratórios.
