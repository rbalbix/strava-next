# GearLife

🚴 **GearLife** (anteriormente *Strava Stats*) é uma aplicação web desenvolvida com Next.js que interage com a API do Strava para acompanhar a vida útil dos seus equipamentos: cada bicicleta cadastrada vira um cartão no painel, com a manutenção dos componentes registrada a partir das atividades e limites de uso em **quilômetros ou horas de pedalagem**.

> 📖 Passo a passo de uso no app: página **`/como-funciona`**.

## 📸 Capturas de Tela

> Estas imagens são geradas pelo script `yarn docs:screenshots` (Playwright), que
> sobe o app localmente e captura as telas com dados fictícios — sem chamadas ao
> Strava e sem dado pessoal. Para regenerar: `yarn dev` em um terminal e
> `yarn docs:screenshots` em outro.

### Entrada e painel

<table>
  <tr>
    <td align="center" width="560"><img src="assets/readme/landing.png" alt="Página inicial do GearLife com o botão Entrar com Strava" width="560"></td>
    <td align="center" width="380"><img src="assets/readme/dashboard.png" alt="Painel autenticado com a lista de equipamentos" width="380"></td>
  </tr>
</table>

### Estatísticas, detalhe do equipamento e códigos

<table>
  <tr>
    <td align="center" width="280"><img src="assets/readme/statistics.png" alt="Modal de estatísticas gerais de ciclismo e corrida" width="280"></td>
    <td align="center" width="340"><img src="assets/readme/equipment-detail.png" alt="Detalhe do equipamento com os componentes e as barras de limite" width="340"></td>
    <td align="center" width="340"><img src="assets/readme/components-codes.png" alt="Modal com a lista de códigos dos componentes" width="340"></td>
  </tr>
</table>

<br/>

### Strava Configuration

![Strava Configuration](assets/config-strava.png)

<!-- CODES_TABLE_START -->
## Lista de códigos dos componentes

> Tabela gerada a partir de `src/services/equipment.ts` (fonte única do
> catálogo) — para atualizar: `node scripts/generate-readme-codes.mjs`.
> No app, a mesma lista está no menu lateral → **Componentes**.

| Componente | Código |
| --- | --- |
| Lubrificação | `lub` |
| Revisão | `review` |
| Lavagem | `clean` |
| Suspensão (rev.) | `suspareview` |
| Shock (rev.) | `shockreview` |
| Suspensão (nova) | `suspension` |
| Shock (novo) | `newshock` |
| Suspensão (kit) | `suspakit` |
| Shock (kit) | `shockkit` |
| Pneus (par) | `tires` |
| Pneu dianteiro | `fronttire` |
| Pneu traseiro | `reartire` |
| Câmaras (par) | `tubes` |
| Selante | `tubeless` |
| Câmara dianteira | `fronttube` |
| Câmara traseira | `reartube` |
| Avanço | `stem` |
| Guidão | `handlebar` |
| Rodas (par) | `wheelset` |
| Roda dianteira | `frontwheel` |
| Roda traseira | `rearwheel` |
| Rolamento de direção | `headset` |
| Rolamento de cubo | `hubs` |
| Pivôs | `pivots` |
| Pastilhas (par) | `brakes` |
| Pastilha dianteira | `frontbrake` |
| Pastilha traseira | `rearbrake` |
| Discos (par) | `disks` |
| Disco dianteiro | `frontdisk` |
| Disco traseiro | `reardisk` |
| Calipers (par) | `calipers` |
| Caliper dianteiro | `frontcaliper` |
| Caliper traseiro | `rearcaliper` |
| Sangria de freio | `bleed` |
| Manetes (par) | `levers` |
| Manete esquerda | `leftlever` |
| Manete direita | `rightlever` |
| STI (par) | `stis` |
| STI esquerda | `leftsti` |
| STI direita | `rightsti` |
| Fita do guidão | `tape` |
| Manopla | `grip` |
| Canote (retrátil ou não) | `dropper` |
| Canote (rev.) | `seatpostreview` |
| Selim | `saddle` |
| Pedais | `pedal` |
| Corrente | `chain` |
| Movimento central | `bb` |
| Cassete | `cassette` |
| Pedivela | `crankset` |
| Potenciômetro | `powermeter` |
| Coroa | `coroa` |
| Guia de corrente | `guide` |
| Câmbio dianteiro | `frontderailleur` |
| Câmbio traseiro | `rearderailleur` |
| Roldanas do câmbio | `pulley` |
| Trocador traseiro | `rearshifter` |
| Cabos de câmbio | `cables` |
| Luzes (par) | `lights` |
| Luz dianteira | `frontlight` |
| Luz traseira | `rearlight` |
| E-bike | `ebike` |
| Capacete | `helmet` |
| Sapatilha | `shoes` |
| Freehub | `freehub` |
<!-- CODES_TABLE_END -->

## 🚀 Tecnologias Utilizadas

- **Next.js** - Framework React para aplicações web
- **React.js** - Biblioteca para construção de interfaces
- **TypeScript** - Tipagem estática para JavaScript
- **Strava API** - Integração com a plataforma Strava

## 📦 Instalação e Configuração

### 🔹 Pré-requisitos

Antes de iniciar, certifique-se de ter instalado:

- **Node.js** (versão 20 ou superior — a CI usa Node 22)
- **Yarn** ou **npm**
- Uma conta de desenvolvedor no **Strava API**

### 🔹 Clonando o Repositório

```sh
 git clone https://github.com/rbalbix/strava-next.git
 cd strava-next
```

### 🔹 Instalando Dependências

Com `npm`:

```sh
npm install
```

Com `yarn`:

```sh
yarn install
```

### 🔹 Configurando Variáveis de Ambiente

Use o arquivo de exemplo como ponto de partida e depois ajuste os valores para o seu ambiente:

```sh
cp .env.example .env.local
```

O arquivo `.env.local` deve conter as seguintes variáveis:

```ini
CLIENT_ID=SEU_CLIENT_ID
CLIENT_SECRET=SEU_CLIENT_SECRET
GRANT_TYPE=authorization_code
RESPONSE_TYPE=code
APPROVAL_PROMPT=auto
STRAVA_SCOPE=read,profile:read_all,activity:read_all
VERIFY_TOKEN=SEU_VERIFY_TOKEN_WEBHOOK
WEBHOOK_ALLOWED_IPS=IP_OU_CIDR1,IP_OU_CIDR2 # opcional
WEBHOOK_SUBSCRIPTION_ID=SEU_SUBSCRIPTION_ID
UPSTASH_REDIS_REST_URL=SUA_UPSTASH_REDIS_REST_URL
UPSTASH_REDIS_REST_TOKEN=SEU_UPSTASH_REDIS_REST_TOKEN
RESEND_API_KEY=SUA_RESEND_API_KEY
RESEND_EMAIL_FROM=SEU_EMAIL_FROM
NEXT_PUBLIC_CONTACT_EMAIL=SEU_EMAIL_DE_CONTATO
NEXT_PUBLIC_APP_URL=http://localhost:3000
INTERNAL_API_TOKEN=TOKEN_INTERNO_FORTE
```

🚨 **Atenção**: Nunca compartilhe suas credenciais publicamente!

### 🔹 Executando o Projeto

Com `npm`:

```sh
npm run dev
```

Com `yarn`:

```sh
yarn dev
```

O projeto estará disponível em `http://localhost:3000`

### 🔹 Validando a Qualidade Localmente

Para rodar o pipeline principal de qualidade localmente:

```sh
yarn validate
```

Esse comando executa, em sequência:

- `yarn lint`
- `yarn typecheck`
- `yarn test`
- `yarn build`

Comandos úteis adicionais:

- `yarn test:unit`
- `yarn test:integration`
- `yarn test:regression`
- `yarn test:coverage`
- `yarn test:e2e:smoke`
- `yarn test:e2e:ui`
- `yarn docs:screenshots` — regenera as imagens deste README e da página
  `/como-funciona` (requer o servidor local rodando)

## 🛠️ Estrutura do Projeto

```plaintext
📂 strava-next
 ├── 📁 src
 │    ├── 📁 components   # Componentes React (painel, modais, sidebar)
 │    ├── 📁 pages        # Páginas Next.js e rotas /api/*
 │    ├── 📁 services     # Integrações: Strava, Redis, email, métricas
 │    ├── 📁 contracts    # Schemas Zod e tipos das APIs
 │    ├── 📁 contexts     # Contextos React (sessão, toast)
 │    ├── 📁 hooks        # Hooks (ex.: polling do painel)
 │    ├── 📁 lib          # apiClient, sessão, registro do service worker
 │    ├── 📁 server       # Validação de ambiente server-side
 │    ├── 📁 styles       # CSS Modules e globals
 │    ├── 📁 utils        # Funções auxiliares
 │    └── 📁 config       # Configurações compartilhadas
 ├── 📁 public            # Manifest, service worker, ícones e imagens
 ├── 📁 assets            # Imagens deste README
 ├── 📁 scripts           # Automação (capturas, e2e, relatórios)
 ├── 📁 tests             # unit / integration / regression
 ├── 📁 docs              # ADRs e documentos de planejamento
 ├── .env.example         # Modelo de variáveis de ambiente
 ├── package.json         # Configuração do projeto
 └── Readme.md            # Documentação
```

## 📡 API do Strava

A aplicação consome a API do Strava para obter dados do usuário. Para mais detalhes sobre os endpoints disponíveis, consulte a documentação oficial:
🔗 [Strava API Docs](https://developers.strava.com/docs/reference/)

## 📈 Métricas e Validação

### Como consultar as métricas

As métricas são expostas em formato Prometheus no endpoint:

```sh
GET /api/metrics
```

Exemplo local:

```sh
curl -s \
  -H "X-Internal-Api-Key: $INTERNAL_API_TOKEN" \
  http://localhost:3000/api/metrics
```

Exemplo em produção:

```sh
curl -s \
  -H "X-Internal-Api-Key: $INTERNAL_API_TOKEN" \
  https://SEU_DOMINIO/api/metrics
```

Contadores principais monitorados:

- `webhook_events_total`
- `webhook_validation_failed_total`
- `token_refresh_attempts_total`
- `token_refresh_success_total`
- `token_refresh_failure_total`
- `activity_processed_total`
- `activity_failed_total`
- `email_sent_total`
- `email_failed_total`

As métricas são persistidas no Redis para refletir contagem agregada entre instâncias.

### Checklist de validação

1. Confirmar variáveis obrigatórias em ambiente:
   `CLIENT_ID`, `CLIENT_SECRET`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `INTERNAL_API_TOKEN`, `WEBHOOK_SUBSCRIPTION_ID`.
   Opcional: `WEBHOOK_ALLOWED_IPS` para restringir origem por IP/CIDR.
2. Subir aplicação e validar build:
   `yarn build`.
3. Disparar fluxo de login OAuth e confirmar retorno sem erro — o cookie HttpOnly `gl_session` deve ser emitido e a chave `strava:session:<sha256(token)>` criada no Redis com TTL de 30 dias (sessão real, D6/PR 2). Um logout em seguida deve apagar a chave e limpar os cookies.
4. Consultar `/api/metrics` e verificar se os contadores retornam em texto Prometheus.
5. Enviar webhook válido e verificar incremento em `webhook_events_total`.
6. Enviar payload inválido e verificar incremento em `webhook_validation_failed_total`.
7. Simular envio de email interno e validar `email_sent_total` (ou `email_failed_total` em caso de erro).
8. Validar logs estruturados (`pino`) nos módulos de webhook, estatísticas, tokens e email.

## 🔔 Limites por Equipamento (km ou horas de pedalagem)

Esta funcionalidade permite que o usuário defina um limite por componente do equipamento (por exemplo, `chain`, `tire`, `brake pads`), em quilômetros ou em horas de pedalagem. A unidade é escolhida no editor do limite, sem sugestão nem conversão automática. O aplicativo compara o consumo acumulado do equipamento na unidade escolhida com o limite configurado e mostra indicadores visuais quando o limite é alcançado ou ultrapassado.

- Chave Redis: `strava:equipment-thresholds:<athleteId>` — armazena JSON com o formato `{ [gearId]: { [equipmentId]: { value: number, unit: 'km' | 'h' } } }`. Registros antigos gravados como número puro são normalizados na leitura para `{ value, unit: 'km' }`; o armazenamento só é reescrito no formato novo quando o usuário salva o limite novamente.
- Ao abrir o painel, se algum equipamento estiver `overdue` (>= 100% do limite), uma modal de alerta será exibida listando os itens afetados.
- Cada `CardItem` exibe uma barra de progresso compacta quando houver limite configurado, avaliada na unidade do limite: `km` usa a distância acumulada e `h` usa o tempo de pedalagem (`moving time`) acumulado desde a última manutenção.
  - `normal`: < 80%
  - `warning`: 80–100%
  - `overdue`: >= 100%

Como testar localmente:

```sh
# rodar apenas os testes relacionados com a feature
yarn vitest \
  tests/unit/utils/thresholds.test.ts \
  tests/unit/services/thresholds.test.ts \
  tests/integration/equipment-thresholds.test.ts \
  tests/regression/threshold-unit-flows.test.tsx \
  tests/unit/components/threshold-alert-modal.test.tsx \
  tests/unit/components/card-detail-modal.save.test.tsx \
  tests/unit/components/card-item.progress.test.tsx \
  tests/unit/components/stats.test.tsx \
  tests/unit/components/modal-related.test.tsx \
  tests/unit/lib/apiClient.test.ts

# rodar todos os testes
yarn vitest
```

### Testes automatizados

O projeto possui cobertura automatizada para:

- testes unitários
- testes de integração
- testes de regressão
- smoke tests e fluxos de UI via scripts dedicados

O gate principal de CI valida `lint`, `lint:colors`, `typecheck`, `test`, `build` e o smoke test (`yarn test:e2e:smoke:ci`).

## 🚴 Médias de uso

No menu lateral → **Médias de uso**, cada bicicleta apresenta os componentes e
serviços registrados, com médias em quilômetros e horas de pedalagem. Se uma
bicicleta não tiver registros, o card informa essa condição.

As médias são calculadas com os valores de km e horas acumulados para o equipamento. As médias dos equipamentos que possuem apenas uma manutenção ficarão em branco.

## 🚲 Removendo uma bike da lista

O painel lista os equipamentos **ativos** retornados pela API do Strava — o
GearLife não oferece um botão para ocultar uma bike. Quando você não quiser
que uma bike apareça na lista, aposente-a na lista de Equipamentos do Strava:
no site, abra **Configurações → Meu equipamento**, passe o mouse sobre a bike
e escolha **Aposentar**.

Equipamentos aposentados deixam de ser retornados pela API do Strava. Na
próxima atualização do painel (cache de até 60 segundos), o cartão some do
GearLife — junto com os alertas de limite e as médias de uso daquela bike.
O histórico das atividades é preservado no Strava e a bike pode ser
reativada nas mesmas configurações.

## 📱 PWA e Aplicativo Nativo com Capacitor

O projeto já inclui a base para instalação como PWA e empacotamento com
Capacitor para App Store e Google Play.

### PWA

A aplicação publica:

- `public/manifest.webmanifest`: metadados de instalação, cores e ícones.
- `public/sw.js`: service worker de produção para assets estáticos e fallback
  offline.
- `public/offline.html`: tela simples quando o usuário navega sem conexão.
- `public/icons/*`: ícones 192px, 512px e maskable.

O service worker é registrado apenas em produção para evitar cache agressivo no
desenvolvimento local. Rotas `/api/*` não são cacheadas para preservar dados
autenticados e evitar respostas desatualizadas do Strava.

### Capacitor

Como o GearLife usa SSR, API routes, OAuth server-side, Redis e webhooks, o app
nativo deve carregar uma URL HTTPS de produção. Configure:

```ini
CAPACITOR_SERVER_URL=https://SEU_DOMINIO
NEXT_PUBLIC_APP_URL=https://SEU_DOMINIO
```

O Capacitor lê `CAPACITOR_SERVER_URL` do ambiente, `.env.local` ou `.env`.

Depois gere ou sincronize os projetos nativos:

```sh
yarn cap:add:android
yarn cap:add:ios
yarn cap:sync
```

Com os projetos criados:

```sh
yarn cap:open:android
yarn cap:open:ios
```

Observações importantes:

- Para builds de loja, não use `localhost` em `CAPACITOR_SERVER_URL`.
- O redirect OAuth cadastrado no Strava precisa apontar para
  `https://SEU_DOMINIO/api/authorize`.
- Os segredos (`CLIENT_SECRET`, Redis, Resend e `INTERNAL_API_TOKEN`) continuam
  somente no servidor.
- Antes de submeter às lojas, revise política de privacidade, telas de
  permissões, ícones/splash nativos e textos de coleta de dados.

## ✅ Melhorias Futuras

- [ ] Melhorar a interface para dispositivos móveis 📱
- [x] Publicar um `.env.example` para acelerar o onboarding
- [x] Adicionar smoke tests obrigatórios na CI
- [ ] Adicionar cache para reduzir chamadas à API 🚀

## 🤝 Contribuição

Contribuições são bem-vindas! Para colaborar:

1. Faça um fork do projeto 🍴
2. Crie uma branch com a nova funcionalidade: `git checkout -b minha-feature`
3. Faça commit das alterações: `git commit -m 'Minha nova feature'`
4. Envie para o repositório remoto: `git push origin minha-feature`
5. Abra um Pull Request 🚀

## 📜 Licença

Este projeto é distribuído sob a licença MIT. Veja mais detalhes no arquivo `LICENSE`.

---

Feito com ❤️ por [rbalbix](https://github.com/rbalbix) 🚴‍♂️

</br>
<div align="center">
  <img alt="GitHub language count" src="https://img.shields.io/github/languages/count/rbalbix/strava-next">

  <img alt="Repository size" src="https://img.shields.io/github/repo-size/rbalbix/strava-next">

  <img alt="GitHub last commit" src="https://img.shields.io/github/last-commit/rbalbix/strava-next">

  <img alt="Repository issues" src="https://img.shields.io/github/issues/rbalbix/strava-next">

  <img alt="GitHub pull requests" src="https://img.shields.io/github/issues-pr/rbalbix/strava-next">

  <img alt="License" src="https://img.shields.io/badge/license-MIT-brightgreen">

  <img alt="License" src="https://img.shields.io/badge/commitizen-friendly-brightgreen.svg">

![Anurag's GitHub stats](https://github-readme-stats.vercel.app/api?username=rbalbix&show_icons=true&theme=dracula)

</div>

## Contribuidores

<a href="https://github.com/rbalbix/strava-next/graphs/contributors">
  <img src="https://contributors-img.web.app/image?repo=rbalbix/strava-next" alt="Lista de contribuidores"/>
</a>

<!-- TEST_STATUS_START -->
## Test Status

Last update: 2026-11-19T13:40:00.048Z

| Metric | Coverage |
| --- | ---: |
| Lines | 99.06% |
| Statements | 99.06% |
| Functions | 100.00% |
| Branches | 94.32% |

Run locally:
- `yarn test:unit`
- `yarn test:regression`
- `yarn test:coverage`
<!-- TEST_STATUS_END -->
