# PRD: Médias de uso de componentes

## Visão geral

Quem usa o GearLife precisa entender quanto tempo seus componentes costumam durar. Esta funcionalidade adiciona ao menu lateral a opção **Médias de uso**, que abre um modal com cards expansíveis organizados por bicicleta.

A seção apresenta as médias de quilômetros e horas de pedalada com base nos registros de manutenção e serviço. Assim, a pessoa pode estimar a duração típica de cada componente a partir do próprio histórico. A média não é uma previsão de desgaste futuro.

O Strava permite associar componentes às bicicletas, e outros produtos de ciclismo também organizam o uso e a manutenção por bicicleta. [Ajuda do Strava sobre equipamentos](https://support.strava.com/en-us/articles/15402143-how-do-i-add-gear-to-my-activities-on-strava), [VeloStatus](https://app.velostatus.com/), [mainTrack](https://maintrack.app/)

## Objetivos

- Ajudar ciclistas a estimar quanto cada componente ou serviço costuma durar.
- Mostrar as médias em quilômetros e horas de pedalada, organizadas por bicicleta.
- Explicar quais registros entram no cálculo, para que as médias sejam interpretadas corretamente.

## Histórias de usuário

- Como ciclista com várias bicicletas, quero abrir o card de uma bicicleta e consultar as médias de uso dos componentes e serviços registrados, para estimar sua duração típica.
- Como ciclista, quero ver as médias em quilômetros e horas, para usar a medida mais adequada a cada componente.
- Como ciclista, quero entender como as médias são calculadas, para não confundi-las com o uso atual ou uma previsão.

## Funcionalidades principais

### Acesso pelo menu lateral

Adicionar ao menu lateral o item **Médias de uso**, que abre o modal correspondente.

### Cards expansíveis por bicicleta

Exibir um card expansível para cada bicicleta no modal. Ao abrir um card, mostrar uma tabela semântica com os componentes e serviços registrados para aquela bicicleta, suas médias em quilômetros e horas de pedalada e a data do registro mais recente na coluna “Último”, formatada como `dd/MM/yyyy`. Em telas estreitas, adaptar a tabela mantendo os rótulos e as unidades claros.

### Valores médios

- Calcular a média aritmética dos valores de uso registrados para cada componente ou serviço.
- Incluir todos os tipos de equipamentos e serviços registrados.
- Usar somente valores de registros de manutenção ou serviço. Não calcular a diferença entre registros nem incluir o uso desde o registro mais recente.
- Apresentar sempre as médias em km e horas.
- Deixar os dois valores em branco quando houver apenas um registro.

### Explicação do cálculo

Exibir a frase explicativa no modal **Médias de uso**, na página **Como funciona** e na documentação do produto, incluindo o README:

> As médias são calculadas com os valores de km e horas acumulados para o equipamento. As médias dos equipamentos que possuem apenas uma manutenção ficarão em branco.

## Experiência do usuário

1. A pessoa abre o menu lateral e seleciona **Médias de uso**.
2. O modal abre e explica brevemente o cálculo.
3. A pessoa vê um card fechado para cada bicicleta.
4. Ao expandir um card, consulta a tabela de componentes e serviços registrados, com as médias em km e horas.
5. Se houver apenas um registro, os dois valores ficam em branco; a explicação da página esclarece o motivo.

Os cards devem funcionar por toque e teclado, com foco visível e indicação clara de quando estão abertos ou fechados.

## Restrições de alto nível

A funcionalidade usa o histórico de atividades e os registros de manutenção disponíveis no GearLife. As médias refletem somente esse histórico.

## Fora do escopo

- Prever a duração futura de um componente.
- Comparar os componentes de uma pessoa com os dados de outras pessoas.
- Adicionar lembretes ou recomendações de manutenção.
- Criar ou editar registros de manutenção nesta seção.
- Classificar componentes ou bicicletas por desgaste.

## Plano de lançamento por fases

### MVP (Fase 1)

- Adicionar o item no menu lateral e os cards expansíveis por bicicleta.
- Exibir as médias dos componentes e serviços em km e horas.
- Deixar os dois valores em branco quando houver apenas um registro.
- Explicar o cálculo na tela, no README e na página Como funciona.

**Critério de sucesso:** ciclistas conseguem encontrar a média de um componente e explicar quais registros entram no cálculo.

### Fase 2

Revisar o uso e o feedback das pessoas. Melhorar os rótulos ou a apresentação em dispositivos móveis caso haja dificuldade para interpretar ou comparar os valores.

**Critério de sucesso:** as pessoas entendem as médias sem confundi-las com o uso atual ou com uma previsão de duração.

### Fase 3

Não há funcionalidades adicionais definidas para esta fase. Reavaliar o escopo futuro com base nos dados de uso e no feedback.

## Métricas de sucesso

- **Conclusão da tarefa principal:** em sessões de usabilidade, a pessoa consegue encontrar a média de um componente e explicar que ela considera os registros existentes, mas exclui o uso atual.
- **Adoção:** acompanhar a proporção de pessoas ativas e autenticadas que abrem a seção. Definir uma meta após estabelecer uma referência inicial.
- **Compreensão:** verificar se as pessoas entendem por que as médias ficam em branco e não as interpretam como uma previsão.

## Riscos e mitigações

- **A pessoa pode interpretar a média como uma previsão de duração.** Explicar que ela resume o histórico registrado e não prevê o uso futuro.
- **Valores em branco podem parecer dados ausentes.** Informar que um único registro não é suficiente para calcular a média.
- **A tabela pode ser difícil de consultar no celular.** Adaptar a apresentação, mantendo nomes, valores e unidades associados.
- **O histórico registrado pode estar incompleto.** Explicar que as médias usam os registros disponíveis no GearLife.

## Registros de decisão de arquitetura

- [ADR-001: Apresentar médias em um modal próprio](adrs/adr-001.md) — Adiciona acesso pelo menu lateral a cards expansíveis por bicicleta e uma tabela de médias.

## Questões em aberto

Nenhuma questão de produto permanece aberta.
