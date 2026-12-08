# Relatório técnico: ficha automática do Marvel Multiverse RPG (v1.2.0)

Sistema: `Sennaorevoltado/mmrpg`, adaptação de fãs do sistema de mjording / Rollbones (MIT) para Foundry v13/v14. Este relatório descreve o que a versão 1.2.0 faz, como foi conferida e o que ainda depende de teste no Foundry de verdade.

## 1. O que foi conferido e o que foi achado

| Gravidade | Problema encontrado | Situação |
|---|---|---|
| Crítico | O registro de atividade usava o campo `system.history`, o mesmo do texto da biografia: o texto da história do personagem seria apagado | Corrigido: o registro é `system.activityLog`; há teste que garante que a biografia continua intacta |
| Alto | Importar um personagem com forma ligada somava de novo o aumento de Saúde e Foco da forma (80 em vez de 70) | Corrigido: a importação devolve Saúde e Foco ao valor exportado |
| Alto | Poderes de dois conjuntos (por exemplo "Martial Arts, Super-Strength", 9 poderes) ficavam sem valor no seletor da ficha do item e perderiam o conjunto ao salvar | Corrigido: o valor é mantido na lista |
| Médio | Texto de apoio das caixas de Saúde e Foco quase invisível (cor clara sobre fundo claro) | Corrigido no CSS |
| Médio | Número do Karma cortado no cabeçalho e campo "Qtd." cortado no Foco | Corrigido no CSS |
| Médio | Efeitos de condição apareciam com a chave de idioma no lugar do nome (no Foundry simulado) | Corrigido no simulador (o Foundry real traduz sozinho) |
| Baixo | Chaves de idioma novas sem uso na validação | Só avisos; não afetam o jogo |

Integridade do conteúdo do livro (arquivo privado de 609 itens): 408 poderes, 68 traços, 62 tags, 41 origens, 18 ocupações e 12 armas. Nenhum pré-requisito de poder aponta para poder inexistente, nenhuma concessão de origem ou ocupação aponta para item inexistente e todas as origens têm concessões. Há 226 poderes com custo de Foco, 29 de custo variável e 31 narrativos.

## 2. Estrutura da ficha

Abas: Atributos, Construção, Combate, Condições, Formas, Equipamento, Biografia, Efeitos, Histórico. Dados e interface ficam separados:

- `module/helpers/rules.mjs`: regras puras (sem Foundry), testáveis.
- `module/helpers/vitals.mjs`: dano, cura, Foco, Karma, recuperação, descanso, condições e dano de fim de turno.
- `module/helpers/sheet-data.mjs`: dados que a tela mostra (construção, biblioteca, histórico).
- `module/helpers/character-io.mjs`: exportar e importar o personagem em JSON.
- `module/data/*`: modelos de dados (campos novos: `autoResources`, `heroic`, `powerTraitSwaps`, `extraPoints`, `activityLog`; nos poderes: `focusCost`, `focusVariable`, `minRank`, `narrative`, `specialTraining` e os pré-requisitos).
- O upstream (mjording/marvel-multiverse) não foi alterado; este repositório é uma cópia adaptada.

Regras automatizadas: Saúde = Resiliência × 30 e Foco = Vigilância × 30 (mínimo 10; multiplicador configurável), Karma = Rank, Corrida = 5 + 1 por 5 de Agilidade, pontos de atributo 5 × Rank (teto 3 + Rank, mínimo −3), escolhas de poder 4 × Rank, de traço = Rank, bônus temático, pré-requisitos, Sturdy N como Redução de Dano, dano d616 com multiplicador e Fantástico, recuperação com Karma, descanso, 14 condições com efeitos nos números, estados de Saúde e Foco no zero e no negativo.

## 3. Terminologia (PT-BR, com o termo em inglês onde ajuda)

Saúde (Health), Foco (Focus), Karma (Karma), Defesa (Defense), Iniciativa (Initiative), Redução de Dano (Damage Reduction), Sucesso Fantástico (Fantastic Success, "M" do dado Marvel), Vantagem/Desvantagem na rolagem aparecem como Edge e Trouble nos botões do cartão. Condições: Em Chamas (Ablaze), Sangrando (Bleeding), Cego (Blinded), Surdo (Deafened), Desmoralizado (Demoralized), Agarrado (Grabbed), Imobilizado (Pinned), Paralisado (Paralyzed), Caído (Prone), Atordoado (Stunned), Surpreso (Surprised), Inconsciente (Unconscious), Abalado (Shattered), Morto (Killed). Nomes de poderes, traços, tags e origens ficam em inglês (como no livro), com a ficha em português.

## 4. Testes

- 218 testes automáticos, 217 passam e 1 é pulado (o do conteúdo privado, que só roda quando o arquivo existe na máquina; com o arquivo de 609 itens ele também passa).
- `npm run validate`: sem erros (apenas avisos de chaves de idioma montadas em código).
- Personagem de teste (`tests/fixtures/personagem-teste.mmrpg.json`): Rank 3, 15 de 15 pontos de atributo, 11 de 14 escolhas de poder, origem e ocupação concedendo itens sem gastar escolhas; Saúde 60, Foco 30, Karma 3, Corrida 6, Redução de Dano 1 (Sturdy 1). O arquivo não traz texto do livro.
- A demonstração interativa roda o mesmo código num navegador real (Chromium): preencher atributos, dano, cura, Foco, Karma, recuperação, rolagem d616 e aplicação de dano, condições, passar o turno, origem e biblioteca de poderes, exportar e importar, personagem em branco. Sem erros no console, inclusive com uma política de segurança sem `eval`.

## 5. O que NÃO foi testado

O Foundry VTT de verdade não estava disponível. Tudo acima roda sobre um Foundry simulado. Veja `docs/PENDENCIAS.md` para a lista do que conferir ao abrir o sistema no Foundry v13 e v14 e para os pontos de regra marcados como "pendente de validação".

## 6. Conteúdo que falta

Listas de armaduras e equipamentos do livro (só as 12 armas foram importadas); formas (armaduras, formas alternativas e transformações) não vêm no arquivo completo; poderes importados não trazem atributo de ataque nem multiplicador (edite o poder para ele aparecer em Ataques).

## 7. Instalar e usar

1. Instalação: use o `system.json` do release do GitHub, ou descompacte o `.zip` da versão (por exemplo `mmrpg-1.2.1.zip`) em `Data/systems/mmrpg`.
2. Crie um mundo com o sistema, entre como Narrador e, na aba Itens, clique em **Importar conteúdo** e escolha o arquivo `.privado.json` (não publique esse arquivo).
3. Crie um personagem: ele já nasce com Saúde, Foco e Karma cheios. Preencha Rank e atributos; na aba Construção confira os avisos, escolha origem e ocupação e adicione poderes pela biblioteca.
4. Em jogo: aba Combate para dano, cura, Foco, Karma, recuperação e descanso; aba Condições para ligar e desligar condições; aba Histórico para o registro. Para fazer backup do personagem, use Exportar em Histórico.

## 8. Atualização 1.2.1: formas mais fáceis de criar

Problema: para montar uma forma era preciso digitar o caminho técnico do campo (`system.abilities.mle.value`) e escolher um tipo de alteração, e o nome do personagem não mudava ao ligar a forma. O que mudou:

- A aba **Alterações** da ficha da forma virou **Valores**: uma tabela com uma linha por atributo (valor e bônus de Defesa) e por reserva (Saúde máx., Foco máx., redução de dano, Corrida, Iniciativa). A tabela grava as mesmas alterações de antes (nada muda nos dados já salvos), e o que não cabe nela fica no bloco recolhido **Avançado**.
- Novo campo **Nome do token enquanto ligada**: troca o nome do token-modelo e dos tokens do personagem; ao desligar, devolve o nome. Token renomeado à mão não é mexido. O nome do personagem na ficha não muda; o cabeçalho mostra "Forma ligada: ...".
- O botão **+** pergunta nome, categoria e nome do token, cria a forma e já abre a ficha dela. Novo botão **Duplicar** na lista.
- Testes: 21 novos (`tests/forms-sheet.test.mjs`) e 2 antigos ajustados; total de 238 passando (1 pulado: conteúdo privado). Prévia no navegador conferida, com prints.
- Decisão de projeto: em vez de uma segunda ficha de personagem (que duplicaria dados e quebraria o dano, o Karma e o Rank compartilhados), a forma continua dentro do personagem e a ficha dela virou uma mini-ficha.
- Ainda sem teste no Foundry de verdade: troca do nome dos tokens na cena e o diálogo "Nova forma" (usa o `DialogV2`).

## 9. Atualização 1.2.1 (parte 2): velocidades pelos poderes e campos editáveis

Problema: poderes que mudam a velocidade (por exemplo Speed Run) não mudavam a Corrida na ficha, e as velocidades não podiam ser editadas (Escalada, Salto e Natação eram sempre recalculados como metade da Corrida). O que mudou:

- Novo `module/helpers/movement.mjs`, com as regras do livro em funções puras: Speed Run 1 e 2, Speed Swim, Flight 1 e 2, Jump 1 a 3, Wallcrawling, Webgliding, Webslinging, Levitation e os itens Glider e Swingline. Cada velocidade tem também o valor fora de combate (x3 ou x50, conforme o nível).
- Regra do livro: poderes que afetam velocidade não se acumulam (vale o de maior benefício). Por isso todos partem da **Corrida normal**; quem tem Speed Run e Flight não multiplica um pelo outro. A Velocidade de Voo não muda com o tamanho (Resize), então ela usa a Corrida sem o efeito do tamanho.
- Os modos Voo, Planar, Balanço e Levitação aparecem na ficha quando o poder correspondente está nela; com mais de 4 modos a lista passa para duas colunas.
- **Editável**: cada velocidade é um campo. O que se digita vira um ajuste (`system.movement.<modo>.bonus`) somado ao valor calculado, então o ajuste acompanha mudanças de Agilidade, Patamar e poderes. Apagar o campo (ou digitar o valor calculado) volta ao automático. Passar o mouse sobre o campo mostra o valor calculado, o poder de origem e o ajuste. Com uma condição que mexe na velocidade (Cego, Paralisado etc.) o campo fica travado, para não gravar um ajuste errado.
- Nas fichas antigas e no modo manual nada muda: sem poderes de movimento, Escalada, Salto e Natação continuam sendo metade da Corrida.
- Decisões de leitura do livro (confira com a mesa): a Corrida base para Voo, Salto, Planar etc. é a Corrida normal (sem Speed Run); Flight 2 e Speed Run 2 valem x50 sobre o valor já aumentado; poderes temporários (Stilt Steps, Possess Vehicle, Body Sheet) e o traço Unusual Size (que trata o Voo como tamanho Pequeno ou Grande) não entram na conta automática.
- Testes: `tests/movement.test.mjs` (23 novos); total de 262 (261 passando, 1 pulado: conteúdo privado). Prévia do navegador conferida com os 8 modos.

## 10. Atualização 1.2.2: rolagem nas abas (telas baixas)

Problema: nas abas Construção, Combate, Condições, Efeitos e Histórico o conteúdo passava do fim da janela e não dava para rolar (o corpo da ficha cortava o excesso). Com o cabeçalho ocupando cerca de 450 px, em telas que não são gigantes sobrava pouco espaço e o resto ficava inalcançável.

- Essas abas agora rolam dentro delas mesmas (`overflow-y: auto`). Poderes, Formas, Equipamento e Biografia já rolavam dentro dos seus blocos.
- O corpo da ficha tem altura mínima de 320 px: em tela muito baixa a janela inteira passa a rolar, em vez de a aba sumir.
- Conferido no navegador simulando janelas de 990 e 700 px de altura (antes: aba com 435 px visíveis e 910 de conteúdo sem rolagem; depois: rola). Teste de regressão em `tests/sheets.test.mjs`.
- Não mexi no tamanho do cabeçalho (retrato, Dano e Atributos): é a parte que mais ocupa a tela e pode ser compactada em outra rodada, se ainda ficar apertado.

## 11. Atualização 1.2.3: Edge/Trouble e Dano no cartão de rolagem

Problemas vistos nas duas gravações enviadas: (1) depois de aplicar Edge ou Trouble, o botão **Dano** não gerava nada; (2) o cartão ficava feio e confuso; (3) o cartão de dano mostrava "12 Fantástico" sem explicar o dobro.

Causa do Dano: **não confirmada no Foundry de verdade** (não há Foundry aqui). O que se achou lendo o código e as gravações:

- Edge/Trouble recriava a mensagem inteira (`roll.toMessage` + `mergeObject(this.toJSON(), ...)`), regravando autor, som e data, e o erro de qualquer etapa (inclusive o do botão Dano) sumia sem aviso. Agora só a rolagem e o texto do total são gravados, e todo erro do cartão aparece como aviso na tela.
- O Dano lia o dado Marvel por um caminho que dependia de como o Foundry recompõe a rolagem. Agora lê o resultado **ativo** de cada dado, e o ator vem da mensagem (token), da rolagem (`actorUuid`, novo) ou do token selecionado.
- A regra de escolha tinha um erro: com Edge, um 6 comum novo apagava o "M" (Fantástico). Agora o "M" é o melhor do dado Marvel (Edge o mantém, Trouble o tira).
- Era possível aplicar Edge/Trouble várias vezes no mesmo dado, empilhando resultados (visto na gravação). Agora é uma vez por dado. (**Erro meu, corrigido na 1.3.0, seção 12:** o Livro Básico permite empilhar.)
- Edge/Trouble só aparece para quem pode editar a mensagem (autor e Narrador); antes outros donos do personagem viam o botão e o Foundry recusava.
- Fantástico Supremo e Fantástico liam o total do d6 antigo depois do Edge; agora leem o resultado ativo.
- Dano: Redução de Dano que deixa o multiplicador **abaixo de 1** (não só igual a 0) anula o dano inteiro, inclusive o do atributo (Livro Básico, "Damage Reduction"). Antes um multiplicador negativo com atributo alto ainda causava dano.
- Visual: cartão novo (dados menores, Edge/Trouble discretos, total e Dano na mesma linha, a soma "5 + 6 + 4 + 2", Fantástico em dourado); o cartão de dano mostra a conta, a Redução de Dano e "Fantástico dobra o dano: 22 × 2 = 44".
- Testes: `tests/chat-card.test.mjs` (23 novos, em funções puras e com objetos de mentira); total de 285 (284 passando, 1 pulado). Prévia visual conferida no Chromium com os modelos e o CSS reais.
- A conferir no Foundry real: Edge e Trouble num d6 e no dado Marvel, o botão Dano depois disso (com e sem alvo marcado), e o aviso na tela se algo falhar. Se o Dano ainda falhar, a mensagem de erro que aparecer diz o motivo.

## 12. Atualização 1.3.0: gasto de Karma

Pedido: "coisas pra gasto de karma". Escopo escolhido: Edge de Karma na rolagem, Trouble de Karma pelo alvo, Dar Karma (Narrador) e ajuda de aliado na recuperação, com o Livro Básico e duas regras de outros livros (Bad Karma / Karma emprestado, do Spider-Verse; A Primeira Família, do Secret Wars).

**Correção de um erro meu da 1.2.3.** Eu tinha limitado Edge e Trouble a **um por dado**. O Livro Básico diz que eles se empilham (o mesmo dado pode ser re-rolado de novo) e que o Fantástico Supremo (6, M, 6) ignora Trouble. Agora: sem limite por dado, e o Trouble num 6, M, 6 é recusado com aviso. O dado guarda a lista do que recebeu (`options.retro`: edge, trouble, karma-edge, karma-trouble) e a etiqueta mostra cada um; o texto da fórmula vira `3d6khkl` etc.

O que foi feito:

- **Regras** em `module/helpers/karma.mjs` (funções puras): plano de gasto (`planKarmaSpend`: 1 por teste, Weird, empréstimo até o Rank por dia, Karma de colega), efeito na ficha (`karmaAfterSpend`), prêmio que paga Bad Karma antes (`karmaAfterAward`), sono (`karmaAfterSleep`: volta ao padrão, o excesso some, paga Bad Karma, zera o empréstimo).
- **Ficha**: `karma.bad` e `karma.borrowed` (padrão 0). Ações em `vitals.mjs`: `planKarma`, `payKarma`, `awardKarma`, `chargeBadKarma`; `recoveryCheck(actor, type, {helper})`; `rest` usa o sono novo.
- **Cartão**: botões `Karma: Edge` (quem rolou) e `Alvo: Trouble` (Narrador) em `templates/dice/roll.hbs`; o gasto fica em `flags.mmrpg.roll.karma` (por personagem), gravado na mesma atualização da rolagem. A rolagem muda primeiro e o Karma só é gasto depois, para uma falha ao gravar não custar Karma.
- **Escolhas minhas onde o livro cala** (todas fáceis de mudar): o Edge de Karma sugere o pior dado, mas deixa escolher; o Trouble de Karma mira sozinho o melhor dado; com mais de um alvo possível, o Narrador escolhe quem gasta; A Primeira Família tira o ponto do colega com mais Karma; "Cobrou −1" é manual (o livro deixa as consequências do Bad Karma com o Narrador).
- Testes: `tests/karma.test.mjs` (34 novos: regras, ficha, Weird, A Primeira Família, sono, ajuda de aliado, cartão de rolagem, diálogos, textos) e testes antigos de Edge/Trouble reescritos para o empilhamento; total de 328. Prévia visual conferida no Chromium com os modelos e o CSS reais.
- A conferir no Foundry real: os diálogos (qual dado, quem gasta, Dar Karma), a atualização da mensagem com o Karma gasto (`flags.mmrpg.roll.karma`), o Edge/Trouble empilhado, e se o desligar sozinho de A Primeira Família ao fim do combate acontece.

## 13. Atualização 1.4.0: comparação com o sistema do mjording

Pedido: "compare o código do mijgond do Foundry com o nosso, veja o que podemos melhorar e faça". Entendi "mijgond" como **mjording**, autor do sistema `marvel-multiverse` (MIT, v2.2.0) de onde o nosso partiu. Li o repositório dele (ponto de entrada, rolagem, mensagem de chat, ator, item, fichas, modelos de dados, templates, SCSS, ferramentas) e comparei com o nosso.

**O que o mjording tem e nós já temos melhor ou igual:** rolagem d616 e dado Marvel; Edge e Trouble por dado no cartão (a nossa versão também empilha, aceita Karma e protege o 6, M, 6); ficha de personagem e de NPC; tamanho por Efeito Ativo; presets do Dice So Nice; macros de item na barra (a condição de lá, `type !== "Item" || type !== "Weapon"`, é sempre verdadeira e nunca cria o macro; a nossa já foi corrigida); cabeçalho em Configurações; fontes; hooks `rollAttack` e `calcDamage`.

**O que só nós temos:** cálculo automático de Saúde, Foco, Karma, Corrida e Defesa; construção com limites e pré-requisitos; Karma (Edge, Trouble, Bad Karma); 14 condições; formas; importador de conteúdo; arquivo do personagem; Foundry v13 e v14 (o manifesto dele declara a v12 como mínimo); 350 testes e validação estática com CI.

**O que o mjording tem e nós não tínhamos (e viramos):**

- **Janela de bônus situacional** (`roll-dialog.hbs` + `configureDialog`). Lá a janela existe, mas nada a chama e o código dela chama um método que não existe (`_onDamageDialogSubmit`), então não funciona. Aqui virou **Shift + clique → Rolar com opções**: bônus situacional e **NA**. O cartão diz Sucesso ou Falha e acompanha Edge e Trouble.
- **Avaliação de ataque contra os alvos** (`_enrichAttackTargets`). Lá lê `flags.targets`, que nada grava, e usa uma "CA" que o jogo não tem. Aqui o ataque guarda os alvos marcados e o cartão mostra **Acerto ou Erro** contra a Defesa do mesmo atributo.

**O que olhei e deixei de fora:** o cartão de pedido de rolagem (`request-card.hbs`: existe só o modelo, sem código; precisaria de um botão do Narrador no chat, que não dá para conferir sem o Foundry); as ferramentas de build dele (sass, rollup, eslint, pacotes LevelDB: o nosso CSS é simples e o pacote do release já é gerado por `scripts/package.mjs`); suporte ao v12 (o nosso piso é a v13, de propósito).

O que foi feito:

- **Regras puras** em `module/helpers/check.mjs` (`checkOutcome`, `evaluateTargets`, `snapshotTargets`, leitura de bônus e NA) e a janela em `module/helpers/roll-dialog.mjs`.
- **Ator e item**: `rollAbility` aceita `bonus`, `difficulty` e `ask`; `item.roll({ ask })` abre a janela **antes** de gastar Foco. A mensagem guarda `flags.mmrpg.roll.bonus`, `difficulty` e `targets` (só em ataque; teste fora de combate e recuperação não guardam alvos).
- **Cartão**: `buildCheckBlock` (testável) monta o bloco e `_decorateCheck` o põe depois do total, refeito a cada desenho do cartão, então acompanha Edge e Trouble. A Defesa só aparece para o Narrador e o dono do alvo.
- **Escolhas minhas onde o livro cala** (anotadas em PENDENCIAS): igualar acerta; ataque encara a Defesa do mesmo atributo; só o 6, M, 6 é sucesso automático (o mjording trata qualquer Fantástico como acerto automático; mantive a nossa regra do Supremo e deixei o Fantástico comum comparar o total).
- Testes: `tests/check.test.mjs` (21 novos: leitura de bônus e NA, sucesso e falha, Supremo, alvos, bloco do cartão com escape e visibilidade da Defesa, bônus na fórmula, alvos guardados, janela e cancelamento, Foco não cobrado ao cancelar) e 3 testes antigos ajustados; total de 350. Prévia visual (`npm run preview`) conferida no Chromium.
- A conferir no Foundry real: a janela **Rolar com opções** (Shift + clique, pode ser interceptada por algum módulo), a lista de alvos vinda da tecla T, a Defesa em tokens sem vínculo com ator e o bloco depois de Edge e Trouble.

## 14. Atualização 1.5.0: assistente de construção (Subir de Rank)

Pedido: "e se fizermos o up do sistema ser que nem o sistema de d&d, que a seleção de coisas e pontos é feita quando se upa, assim abre espaço na ficha". Respostas às perguntas que fiz: estilo **passo a passo** (confirma só quando tudo cabe nos limites do livro e cria os itens na ficha); cobre **pontos de atributo, poderes, traços e tags, e a criação (Rank 1)**; edição direta continua possível por um botão **Editar livremente**.

O que foi feito:

- **Regras puras** em `module/helpers/levelup.mjs` (testáveis sem Foundry): rascunho, limites de atributo, marcar e desmarcar escolhas, conferência pelo mesmo `buildReport` da aba Construção (pontos, poderes, traços, pré-requisitos, Rank mínimo, o que origem e ocupação concedem), o que bloqueia a confirmação, lista de poderes por conjunto com o motivo de cada bloqueio, e o que será gravado.
- **Janela** em `module/helpers/levelup-app.mjs` (`ApplicationV2`, criada só ao abrir, para o sistema carregar mesmo sem essa API), com o modelo `templates/actor/levelup.hbs` e a leitura da ficha e do mundo em `levelup-view.mjs`. A confirmação (`levelup-apply.mjs`) grava Rank e atributos primeiro, cria os itens (origem e ocupação trazem o que concedem) e anota no Histórico.
- **Ficha**: campo novo `system.freeEdit`. Personagem **novo** nasce travado (Rank e atributos só leitura; sem criar, apagar nem soltar poder, traço, tag, origem e ocupação; sem biblioteca nem seletores). Fichas que já tinham atributos (antigas e importadas) são marcadas como livres na migração, para ninguém ser travado de surpresa. NPC nunca trava. O botão **Editar livremente** liga e desliga. O botão do assistente muda de nome: **Criar personagem**, **Completar construção**, **Subir de Rank**.
- **Escolhas minhas onde o livro cala** (todas em PENDENCIAS): o que bloqueia a confirmação; o Rank sugerido; atributo acima do teto não é cortado; o assistente só adiciona itens (tirar é na edição livre).
- Testes: `tests/levelup.test.mjs` (18, regras) e `tests/levelup-sheet.test.mjs` (24: migração, ficha travada e livre, guardas, modelo de cada passo, confirmar, janela simulada); total de 392 (391 passando, 1 pulado). Prévia visual (`npm run preview`) conferida no Chromium: cada passo da janela e a ficha travada.
- **A conferir no Foundry real** (a janela e a trava só foram vistas no simulador): abrir o assistente, os cinco passos, o filtro de poderes e a rolagem da janela, Confirmar criando os itens e o Histórico, a ficha travada (campos só leitura, sem lixeira nem `+`), arrastar um poder para uma ficha travada (deve avisar) e **Editar livremente**.

## 15. Atualização 1.6.0: ícones padrão nos itens

Pedido: "teria como colocar imagens nos itens do compêndio?". Combinado: **nada de imagem gerada por IA** e nada de arte dos livros no repositório público. Usei ícones de [game-icons.net](https://game-icons.net) (CC BY 3.0, feitos por artistas humanos), recoloridos para o vermelho da ficha, e o usuário aprovou uma prévia de 46 ícones. As imagens próprias do usuário (um `.zip` que ele vai mandar) ficam fora do repositório e do pacote, e têm prioridade sobre os ícones padrão.

O que foi feito:

- **46 ícones** em `icons/default/{padrao,conjuntos,categorias}` (212 KB): 8 por tipo de item, 27 por conjunto de poderes (os 26 do livro mais os poderes de item icônico) e 11 por categoria do compêndio. Créditos de cada ícone e dos seis artistas no `NOTICE`.
- **Regra de escolha** em `module/helpers/item-icons.mjs` (pura, testada sem Foundry): imagem do próprio item > conjunto do poder (primeiro conjunto de "Magic, Telepathy") ou categoria da pasta (itens) > tipo. "Sem imagem" é vazio ou a sacola do Foundry; um ícone do sistema conta como imagem escolhida e não é trocado ao copiar o item para uma ficha.
- **Onde entra**: `Item._preCreate` (itens novos, inclusive os criados na ficha), importador de conteúdo (a `img` do arquivo vale mais), botão **Aplicar ícones padrão** (só Narrador; só itens do mundo sem imagem; lotes de 100), a lista da ficha e a ficha do item (itens antigos mostram o ícone sem precisar de migração).
- **Ficha**: imagem de 28 px ao lado do nome em poderes, traços, tags, armas, equipamentos, formas, origem e ocupação (`.mm-item-icon`).
- **Leitura**: na aba Construção, o nome da origem e da ocupação estava preto sobre o vinho escuro (problema antigo, visto na prévia); ficou claro só ali. Na aba Detalhes (fundo claro) continua escuro.
- Versão 1.6.0.
- **A conferir no Foundry real**: o botão na aba Itens, SVG como imagem de item em todos os lugares do Foundry (barra lateral, token de item, cartão de chat) e a aparência das listas da ficha.
- **Depois**: aplicar as imagens do usuário (nomes combinados na lista de imagens) por um passo privado; esse passo sobrescreve de propósito os ícones padrão.

## 16. Atualização 1.7.0: Defesa certa em cada poder de ataque

Pedido: usar o backup do mundo do usuário (pacote de itens da versão 2.2.0 do sistema original) para trazer, ao arquivo privado do compêndio, a configuração de ataque dos poderes e o homebrew dele. Ao comparar, apareceu uma limitação do sistema: o cartão de ataque sempre conferia a Defesa do **mesmo** atributo rolado, mas vários poderes mandam outra (Hex Bolt ataca com Ego contra a Defesa de Agilidade).

O que foi feito:

- **`defenseKeyFor`** em `module/helpers/check.mjs` (pura): o atributo da Defesa pedido pelo poder, ou o do próprio ataque quando o pedido é vazio ou inválido.
- **Poder**: `Item.roll` passa o campo `attackTarget` ("Contra a defesa de") como `defense` para `rollAbility`, que o guarda em `flags.mmrpg.roll.defense`. **Arma** continua com a regra de sempre (mesmo atributo), porque `attackTarget` da arma nasce como Corpo a Corpo e mudaria o comportamento de todas as armas de longo alcance.
- **Cartão**: `_decorateCheck` lê `defense` e `buildCheckBlock` confere o alvo contra essa Defesa. Mensagens antigas (sem `defense`) continuam como antes.
- Testes novos em `tests/check.test.mjs` (poder manda Defesa de outro atributo, arma não, pedido inválido volta ao atributo do ataque, mensagem sem o campo); total de 429 testes (428 passando, 1 pulado).
- **Importar de novo completa o que já existe** (`fillPatch` e `isEmptyValue` em `module/helpers/importer.mjs`): um item que já está no mundo (mesmo tipo, nome e pasta) recebe só os campos de `system` que estão vazios nele e preenchidos no arquivo; nada preenchido é trocado. A imagem do arquivo só troca o ícone padrão do sistema ou a sacola do Foundry. Antes, o importador pulava o item inteiro, então um arquivo novo com os poderes de ataque configurados não chegaria a quem já tinha importado o compêndio. O aviso final passou a dizer `criados / completados / sem mudança`. Testes novos em `tests/importer.test.mjs`.
- Versão 1.7.0.
- **A conferir no Foundry real**: importar duas vezes o mesmo arquivo (a segunda deve completar/ignorar, sem duplicar) e um poder com atributo de ataque diferente da Defesa (ex.: Ego contra Agilidade) com um alvo marcado: o cartão deve mostrar a Defesa de Agilidade do alvo.

## 17. Atualização 1.8.0: manobra de equipe

Pedido: a manobra de equipe (Livro Básico, p. 38-39) virar uma função do sistema, com janela própria, e não só dois seletores na ficha. A ideia veio da janela de outro sistema de Foundry (tipo, nível com o custo, reunir a equipe no chat, lista de membros, ativar).

O que foi feito:

- **Regras puras** em `module/helpers/team-maneuver.mjs`: nível máximo pelo Rank médio (arredondado para baixo), custo de Foco (5, 10, 15), Redução de Dano (2, 4, 8), reunião (entrar, sair, escolher), pagamento (Foco, senão 1 de Karma, senão fica de fora), conferência da ativação (`planActivation`) e a trava de uma manobra por batalha.
- **Mesa** em `module/helpers/team-maneuver-run.mjs`: a reunião é uma mensagem do chat (o estado fica nas flags dela, então todos veem a mesma lista); como o jogador só mexe no próprio personagem, o pedido vai por **socket** e o **Narrador ativo** aplica (`applyOp`), conferindo quem pediu. A ativação cobra o Foco ou o Karma com `spendFocus` e `spendKarma` (histórico da ficha incluído), grava a trava nas flags do combate, cria o efeito defensivo e posta o cartão do efeito.
- **Efeito defensivo**: Active Effect de uma rodada com `system.healthDamageReduction` em modo `upgrade` (vale o maior, como manda o Livro). O sistema apaga o efeito sozinho quando a rodada muda (`updateCombat`) e quando o combate acaba (`deleteCombat`), sem depender de como a v13 e a v14 expiram duração. Ofensiva e reagrupar ficam só como cartão de chat com o texto do efeito.
- **Janela** em `module/helpers/team-maneuver-app.mjs` (`ApplicationV2`, criada na primeira abertura) com os dados de `team-maneuver-view.mjs` e o template `templates/apps/team-maneuver.hbs`; botão novo na ficha (ao lado do tipo e do nível) e botão **Abrir** no cartão do chat. Textos em pt-BR e en; a validação ganhou as chaves montadas em código.
- O Foundry simulado dos testes ganhou mensagens do chat com `id`, `getFlag` e `update`, `game.messages`, `game.socket` e `Actor#testUserPermission`. A prévia (`npm run preview`) ganhou a janela (rascunho e reunião) e os cartões do chat.
- Testes novos em `tests/team-maneuver.test.mjs` (31; total de 460 testes, 459 passando e 1 pulado): tabela do livro, reunião, permissões, pedido por socket, custo e Karma, trava por batalha, Redução de Dano sem somar, limpeza por rodada e dados da janela. Seis regras foram quebradas de propósito para conferir que os testes as pegam.
- **Retrato dos membros**: um jogador pode não ter permissão para ver o personagem do outro, então cada membro leva na mensagem um retrato (Rank, Foco, Karma e imagem) que o Narrador refaz a cada mudança da reunião; quem enxerga o personagem vê a ficha de verdade. A conta da ativação sempre roda no Narrador, que vê todos.
- Versão 1.8.0.
- **A conferir no Foundry real**: a janela abrindo pelo botão da ficha e pelo cartão; um jogador entrando com o personagem dele e o Narrador vendo a lista mudar; ativar com dois personagens e conferir o Foco (e o Karma, de quem tem pouco Foco); o efeito de Redução de Dano na ficha e sumindo na rodada seguinte (v13 e v14); a trava na segunda tentativa da mesma batalha; o fim do combate limpando os efeitos.

## 18. Atualização 1.9.0: visual escuro da ficha

Pedido: refazer o desenho da ficha de personagem como o de outro sistema de Foundry visto em vídeo (janela escura, painéis cinza-azulados, etiquetas vermelhas inclinadas, abas inclinadas), mantendo as nove abas e todas as funções.

O que foi feito:

- **Camada de tema** no fim de `css/mmrpg.css` ("Tema escuro das fichas"), com variáveis `--mm-*` (fundo, painel, campo, linha, vermelho, azul, amarelo, texto, texto apagado) declaradas em `.marvel-multiverse.sheet` e repetidas nas janelas do assistente e da manobra. As regras antigas ficam como estavam (camada por cima, mesma ordem de especificidade); o que o tema não cobre continua legível. Também desliga o brilho de texto e o vermelho dos links do Foundry sobre o fundo escuro.
- **Cabeçalho** refeito: retrato livre com a etiqueta **Rank** (vermelha) em cima e **Karma** (amarela) embaixo; painel de **Dano** com o nome inteiro do atributo e o ícone M; **Codinome** com as **Ações rápidas** (manobra de equipe, recuperar Saúde, recuperar Foco, descansar, dormir; os quatro últimos reaproveitam os botões `.mm-vital` e o mesmo tratador de cliques); blocos de **Saúde** e **Foco** com a Redução de Dano ao lado do título e barra (vermelha e azul); **Velocidade** com a Iniciativa dentro do bloco; **Atributos** com letra, dado de rolagem, valor, Defesa e Fora de combate. O cabeçalho agora não quebra em duas linhas (`-nowrap`) e a janela abre com 820 px.
- **Manobra de equipe**: os seletores de tipo e nível saíram do cabeçalho e foram para um bloco no começo da aba **Combate**, com o botão **Abrir**; o ícone de grupo das Ações rápidas abre a mesma janela.
- **Abas** inclinadas (as nove cabem), **listas** (poderes, traços, tags, armas, equipamento, formas, efeitos) em linhas cinza com fio vermelho, **botões e campos** das abas Construção, Combate, Condições e Histórico no mesmo cinza.
- **Ficha de NPC** na mesma disposição (retrato e Dano de um lado; Saúde, Foco, atributos, poderes, traços e formas do outro), sem Karma, Velocidade nem abas; os octógonos antigos de Saúde e Foco saíram.
- **Fichas de itens** e as janelas do **assistente de construção** e da **manobra de equipe** no mesmo tema. Os cartões do chat ficaram como estavam.
- Dado novo em `getData`: `abilityRows[].letter` (inicial do nome). Chaves de idioma novas: `Sheet.QuickActions` (e `Sheet.DamageReductionShort` já existia).
- Testes novos em `tests/sheet-design.test.mjs` (13; total de 473 testes, 472 passando e 1 pulado): botões das Ações rápidas e a ligação deles com recuperar, descansar e dormir, seletores só na aba Combate, barras de Saúde e Foco, Redução de Dano, Iniciativa, letras dos atributos, nome inteiro no Dano, ficha de NPC, largura 820 e o CSS (toda variável usada está definida, etiqueta vermelha, abas, Karma amarelo, sem brilho de texto). Duas mutações (hora do sono; nome de uma variável) foram quebradas de propósito para conferir que os testes as pegam.
- Versão 1.9.0.
- **A conferir no Foundry real**: o que a lista de "Não testado" em `docs/PENDENCIAS.md` diz sobre o visual escuro (largura, fonte, ícones, tema do Foundry, NPC, itens, janelas).
- **Atributos em inglês**: a pedido, os nomes dos seis atributos ficaram em inglês em todo o sistema (ficha, cartões do chat, assistente, fichas de item): Melee, Agility, Resilience, Vigilance, Ego e Logic, com as siglas `mel`, `agl`, `res`, `vig`, `ego` e `log`. As iniciais formam MARVEL na tabela da ficha. Só mudou o texto em `lang/pt-BR.json` (inclusive o das condições e das dicas que citam os atributos); as chaves, os dados guardados e o código não mudaram, então fichas e mundos antigos abrem iguais. **Não** mudaram os termos que não são o atributo: "ataques corpo a corpo" (o tipo de ataque), "Armas Corpo a Corpo" e "Alcance corpo a corpo". Teste novo confere que as seis iniciais da ficha formam MARVEL.

## 19. Atualização 1.10.0: Construtor de Personagem

Pedido: tirar a aba **Construção** da ficha e fazer essa função no estilo do "Character Builder" de outro sistema de Foundry (oito passos, vistos em vídeo), conferir as regras nos livros e deixar a ficha o mais completa possível.

O que foi feito:

- **Aba Construção removida** (`actor-build.hbs` e `actor-picker.hbs` apagados, junto com o CSS da biblioteca, dos seletores e da aba). O que ela fazia mora no Construtor; origem e ocupação já tinham as suas listas na **Biografia**, então o bloco de antecedentes que eu tinha posto na aba Atributos saiu (era repetido). A ficha ficou com oito abas.
- **O assistente de cinco passos virou o Construtor de Personagem**, em oito passos: Conceito e Rank, Origem, Ocupação, Traços e Tags, Atributos, Poderes, Dados Pessoais e Revisão. Desenho: lista de passos à esquerda (número, nome e um resumo embaixo, com marca de completo), título vermelho inclinado com a frase da regra, **resumo ao vivo** à direita (Saúde, Foco, Karma, Iniciativa, Corrida, Tamanho, medidores de pontos, escolhas de poder e traços, atributos e o que foi escolhido) e rodapé Cancelar, Voltar, Próximo e Concluir. A janela abre com 1040 x 780 e responde à própria largura (abaixo de 900 px o resumo some; abaixo de 640 px a lista de passos mostra só os números).
- **Regras dos livros que faltavam na ficha**, conferidas no Livro Básico (Cap. 5 e 7): o **conceito em uma frase** (`system.highConcept`, também na Biografia); o **teto de Rank** (`system.rankCap`, padrão 6; o Rank da ficha aparece como "2 / 4" quando o teto é menor); **trocar escolhas de poder por traços ou por pontos de atributo**, uma por uma (`powerTraitSwaps` e `powerPointSwaps`); **Extraordinary Origin e Extra Occupation**, que abrem uma origem e uma ocupação a mais (`backgroundSlots`, contando as cópias que a própria origem concede); **pontos extras** de atributo; e os **dados do personagem** do livro (nome real, gênero, tamanho, altura, peso, olhos, cabelo, equipes e base).
- **Botão Conferência** no cabeçalho, ao lado do Construtor: verde com "tudo certo" ou amarelo com o número de avisos (a dica lista cada um), e abre o Construtor direto na Revisão. A conferência é a mesma de antes (`buildReport`), com dois avisos novos: `originsOver` e `occupationsOver`.
- **Código**: `levelup.mjs` (rascunho, trocas, teto, conceito, dados pessoais, origens e ocupações), `levelup-view.mjs` (os dados de cada passo e do resumo), `levelup-app.mjs` (a janela; ações novas `goto`, `background`, `swap`, `extra` e `image`; o texto digitado entra no rascunho a cada tecla, sem redesenhar), `levelup-apply.mjs` (grava o nome, a imagem, o conceito, o teto, as trocas e os dados pessoais, e o texto do Histórico) e `rules.mjs` (`backgroundSlots`, `clampRankCap`, `BUILD_PROBLEM_CODES`, `PREREQ_KINDS`). `clampRankCap` também trata vazio e nulo como "sem teto" (antes virava 1).
- **Validador**: passou a conferir as chaves montadas em código do Construtor (`LevelUp.step`, `stepTitle` e `stepHint` de cada passo) e os textos de `Build.Problem.*` e `Build.Kind.*` (listas exportadas por `rules.mjs`, com um teste que confere que batem com o que `buildReport` e `checkPrerequisites` produzem). Foram apagadas 22 chaves mortas da aba Construção nos dois idiomas. Avisos de chave sem uso: de 103 para 73, nenhum novo.
- **Testes**: `tests/levelup-sheet.test.mjs` reescrito para os oito passos, a barra Conferência, os campos de digitar, os filtros das listas, o seletor de imagem e cada botão da janela (39); `tests/levelup.test.mjs` reescrito (29); testes novos de regra em `tests/automation.test.mjs` (trocas por ponto, vagas de origem e ocupação, teto de Rank, listas do validador) e de dados em `tests/data.test.mjs`. Total: 503 testes, 502 passando e 1 pulado (o arquivo privado de conteúdo não está nesta máquina).
- **Prévia**: `npm run preview` gera uma página por passo (`construtor-<passo>.html`); foram vistas, com e sem o CSS exagerado do Foundry (`--hostile`), as oito.
- Versão 1.10.0.
- **A conferir no Foundry real**: a lista de "Não testado" em `docs/PENDENCIAS.md` (janela, largura, seletor de imagem, trava, Conferência).
- **Limites conhecidos**: nada disso foi aberto no Foundry de verdade; o dano do resumo é o base (sem bônus de poderes e armas); o Construtor só adiciona poderes, traços, tags, origens e ocupações (tirar ou trocar exige **Editar livremente**); o passo **Dados Pessoais** foi desenhado a partir do livro, porque o vídeo de referência não o mostrou; a troca de escolhas de poder vale para qualquer escolha do Rank, não só as "extras" do livro (veja `docs/PENDENCIAS.md`).

## 20. Atualização 1.11.0: dois nomes, um ícone para cada coisa e acabamento

Pedido, em três partes: (1) "Coloque a parte de Nome e codinome pq só tem codinome e no sistema cobra os dois nomes"; (2) "Veja os ícones de cada coisa e deixe cada um com sua individualidade presente"; (3) "Veja o que dá para melhorar a construção e o HTML ou Java também".

**1. Codinome e Nome real**

- O cabeçalho da ficha de personagem ganhou o **Nome real** (`system.realname`) logo abaixo do **Codinome** (o nome do ator no Foundry: diretório, token, rolagens), em letra menor. O Construtor pede os dois no primeiro passo (que só fica completo com os dois) e mostra os dois no resumo e na Revisão.
- O campo mora num lugar só: o passo **Dados Pessoais** perdeu o nome real, porque o mesmo nome em dois campos do formulário faria o Foundry gravar só o de baixo (um teste confere que o nome aparece uma vez na ficha).

**2. Um ícone para cada coisa**

- **588 ícones novos**, um para cada nome conhecido: 320 poderes, 76 traços, 58 tags, 40 origens, 18 ocupações, 41 armas, 32 equipamentos e 3 formas (traje, forma alternativa e transformação). São de [game-icons.net](https://game-icons.net) (CC BY 3.0, artistas humanos; nenhum gerado por IA), recoloridos e emoldurados na cor do tipo (poderes e formas vermelho, traços azul, tags amarelo, origens verde, ocupações roxo, armas e equipamentos cinza).
- **Reconhecer o nome**: `module/helpers/item-icon-names.mjs` (585 linhas de nomes, em inglês e em português). O nome é comparado sem acento, caixa, pontuação, plural nem número de nível; a linha com mais palavras vence (*Group Flight* não vira *Flight*).
- **Ordem do ícone**: imagem do próprio item, ícone do nome (ou do tipo de forma), ícone do conjunto (poder) ou da categoria do compêndio, ícone do tipo. Nome desconhecido cai no conjunto ou no tipo.
- **Acompanha o item**: `Item._preUpdate` troca o ícone quando o item que ainda usa um ícone do sistema é renomeado, muda de conjunto, de tipo de forma ou de pasta. Imagem escolhida pela pessoa nunca é tocada, nem uma imagem enviada no mesmo update.
- **Itens antigos**: a ficha e as listas recalculam o ícone padrão ao desenhar (`itemImage`), então um item que guardou o ícone antigo do sistema já mostra o novo, sem migração. O botão **Aplicar ícones padrão** e a reimportação do conteúdo também trocam o ícone antigo do sistema pelo do nome (e só esse).
- **Créditos**: `NOTICE` refeito, com a licença, a declaração de que os ícones foram recoloridos e emoldurados, a lista de artistas com os endereços e **uma linha de crédito para cada um dos 634 arquivos** (ícone original e artista). A licença CC BY 3.0 exige crédito e aviso de modificação, por isso o arquivo precisa acompanhar o sistema.
- **Testes** (`tests/item-icons.test.mjs`, 54): cada nome conhecido tem ícone (inglês e português); a tabela não repete nem engole nomes; cada arquivo existe, é um SVG pequeno e simples, nenhum fica sem uso, nenhum repete o desenho de outro; cada tipo tem a moldura da sua cor; o `NOTICE` credita cada arquivo, uma vez só; criar, renomear, mover de pasta, importar, reimportar e aplicar ícones dão o ícone certo e nunca trocam a imagem da pessoa; a ficha mostra o desenho de cada item.

**3. Construtor, HTML e JavaScript**

- **Construtor**: fechar a janela (X, Esc ou Cancelar) com escolhas ainda não aplicadas **pergunta antes de descartar** (`LevelUp.discard*`); ao redesenhar, o **foco do teclado volta** ao mesmo botão ou campo; as linhas de traço e de tag não quebram mais as palavras no meio; o estado de cada opção (bloqueado, já tem, escolhido) fica embaixo do nome.
- **Erro achado ao revisar**: nas fichas de **NPC** as barras de Saúde e de Foco saíam com `style="width: %"` (os pontos só eram calculados para personagens). `getData` agora calcula para todos. Há teste.
- **HTML**: texto alternativo em todas as imagens (vazio onde o nome já está ao lado), nome (`aria-label`) nos campos que não tinham rótulo (ficha de item e de forma, atributos, velocidade, busca e filtros do Construtor), títulos de nível 4 no painel de Dano (antes pulavam de 3 para 6) e todos os botões com `type`.
- **JavaScript**: `module/helpers/a11y.mjs` liga, ao abrir a ficha, o rótulo de cada campo ao campo (clicar no rótulo foca; o leitor de tela diz o nome) e põe as abas e os botões em forma de link no Tab, com Enter e Espaço como clique. Foi removido código sem uso (`categoryIcon`, `registerHelperIfMissing`) e os comentários e textos que ainda diziam "assistente" passaram a dizer "Construtor".
- **Testes novos**: `tests/html-hygiene.test.mjs` (13) confere, em cada ficha, item, janela e passo do Construtor, que as tags fecham em ordem, nenhum id nem nome de campo se repete, nenhum texto de idioma vaza, nenhum link fica dentro de outro, toda imagem tem `alt`, todo botão tem `type`, todo campo tem nome e toda barra tem largura válida; `tests/a11y.test.mjs` (21) cobre os dois ajudantes sobre o HTML de verdade (e que a ficha de personagem e a de item os ligam; foi conferido desligando as chamadas de propósito, e os testes quebram); a janela da manobra de equipe e o cartão do chat passaram a ter a mesma conferência. `tests/levelup-sheet.test.mjs` ganhou os casos da confirmação ao fechar e do foco (46 no total).
- **Total**: 570 testes, 569 passando e 1 pulado (o arquivo privado de conteúdo não está nesta máquina). `npm run validate`: "Tudo certo", 73 avisos de chave sem uso (os mesmos de antes; nenhum novo).
- Versão 1.11.0.
- **A conferir no Foundry real**: a lista de "Não testado" em `docs/PENDENCIAS.md` (ícones no diretório de itens, na barra lateral e no chat; o botão **Aplicar ícones padrão**; a pergunta ao fechar o Construtor; os dois nomes no cabeçalho; o Tab e o Enter nas abas).
- **Limites conhecidos**: o ícone do nome só existe para os nomes que o livro traz (poder, traço ou arma que você inventar usa o ícone do conjunto ou do tipo, e você pode escolher a imagem); nada disso foi aberto num Foundry de verdade, só em testes e em prévias de navegador.

## 21. Atualização 1.11.1: revisão da manobra de equipe

Pedido: "E a manobra de equipe, está tudo certo nele?" Revisão do código, da janela, do cartão e dos testes da manobra contra o Livro Básico (Combate, pp. 38-39, lido no PDF).

**Conferido com o livro (está certo):** equipe de pelo menos 2, sem limite máximo; uma manobra por batalha por personagem; a tabela de níveis (Rank médio 1-2, 3-4, 5-6 = nível 1, 2, 3; 5, 10 e 15 de Foco cada); poder usar um nível menor e pagar o custo menor; pagar o Foco por conta própria, com 1 de Karma no lugar para quem não pode; quem não paga fica sem os benefícios; os textos dos nove efeitos (ofensiva: Edge, rolar de novo com o melhor resultado, Fantástico contra alvos de Rank igual ou maior; defensiva: Redução de Dano 2, 4 e 8 na rodada; reagrupar: Trouble contra a equipe, recuperação como se gastasse Karma, um morto ou Abalado volta a Saúde 0 e Foco 0). A regra geral de gastar Foco (no máximo 5 x Rank de uma vez e nunca abaixo de 1, Cap. 7) é a que a manobra usa. A janela, o cartão do reagrupamento, o cartão da ativação e o bloco da aba Combate foram vistos em prévia (tema escuro) sem problemas.

**Dois pontos fracos achados e corrigidos:**

- **Quem pediu, no socket.** O pedido do jogador ao Narrador trazia o próprio `userId` escrito dentro, e o Narrador confiava nele: qualquer jogador conectado podia emitir um pedido com o `userId` do Narrador e ativar, desfazer ou mudar a reunião de outro jogador (ou pôr o personagem de outro nela). Agora `socketSender` usa o id que o servidor do Foundry acrescenta depois do pedido (`(pedido, idDeQuem)`), ignora o `userId` do pedido quando esse id existe, recusa o pedido que chega com um argumento a mais (cliente tentando se passar por outro) e, se o Foundry não mandar o id, usa o do pedido, como antes. O ouvinte do socket nunca tinha teste: o simulador agora guarda os ouvintes e entrega o pedido como o servidor entrega (`game.socket.receive`).
- **Cobrança pela metade.** A ativação cobrava um membro de cada vez. Se a ficha de um membro tinha sido apagada (a conta ainda o contava como pagante) ou se algo falhasse no meio (erro do banco de dados), quem já tinha pago ficava sem o Foco e a manobra não ativava. Agora: só contam como pagantes os membros que ainda têm ficha; se faltar um depois de começar a cobrar, ou se der erro, o Foco e o Karma já cobrados **voltam** (`healPool`, com a linha "Recuperou ... (Manobra de equipe não ativada, custo devolvido)" no Histórico) e a reunião continua aberta. Texto novo: `TeamManeuver.refundReason`.
- **Testes** (31 para 37): o pedido vale pelo id do Foundry e não pelo `userId`; argumento a mais recusado; sem o id vale o do pedido; só o Narrador ativo atende e pedido sem operação ou sem mensagem é ignorado; ficha apagada não paga; falha no meio devolve Foco e Karma e não deixa nada marcado nem efeito criado. Cada correção foi desfeita de propósito para conferir que o teste a pega. Total: 576 testes, 575 passando e 1 pulado.

**Limites que continuam (já estavam em `docs/PENDENCIAS.md`):** a ofensiva (Edge, rolar de novo, Fantástico) e o reagrupar (Trouble, recuperação, curar um caído) são só o texto do cartão, não mexem nas rolagens; o sistema não confere a distância de 5 casas, o começo da rodada, a comunicação entre os membros nem a troca de tipo uma vez por dia; sem combate ativo não há trava e o efeito de Redução de Dano não sai sozinho; o efeito defensivo vai na ficha do mundo (um token sem ficha própria não o recebe); o aviso de um pedido recusado aparece na tela do Narrador, não na do jogador que pediu. Nada disso foi aberto num Foundry de verdade.

- Versão 1.11.1.

## 22. Atualização 1.12.0: regras que as expansões mudaram

Pedido: "Quais regras dos outros livros faltam?" e, depois da lista, "Comece pelo item 1". Primeiro foi o levantamento (X-Men, Spider-Verse, Secret Wars, Avengers, Cataclysm of Kang e Solo Rules contra o código); o item 1 da lista era corrigir o que as expansões **mudaram** em regras que o sistema já tinha do Livro Básico.

**O levantamento (resumo do que ainda falta, por ordem sugerida):** condições novas (Exausto, Adormecido, Corroído, Infectado, Envenenado); ferramentas do Narrador (Capangas, Desarmar, Pontos de Trama Sinistra, Grandes Lutas); manobras de equipe por equipe; itens icônicos e sedes; veículos e naves; Solo Rules inteiro; regras de campanha (identidades secretas, elenco de apoio, reputação, eventos de Battleworld, clones, simbiontes). O Cataclysm of Kang é uma aventura e quase não traz regra nova.

**O que mudou nesta versão:**

- **Atordoado** (Spider-Verse, X-Men, Avengers, Secret Wars): era "sem ações"; agora é Desvantagem em ação padrão e reação e nenhuma ação de movimento. `rules.mjs`: a condição troca `noActions` por `disadvantage` (velocidade 0 e fim da concentração continuam). `conditionEffects` devolve também `disadvantageFrom` (quais condições dão Desvantagem), e o lembrete do cartão do teste passa a dizer "Trouble: Atordoado" (antes o nome Desmoralizado estava escrito fixo no código). Textos em português e inglês. Abalado não mudou.
- **Iniciativa Fantástica suprema (6M6):** `initiativeBonus` em `d616.mjs` e um aviso no cartão da iniciativa (`mm-initiative-note`): rodada bônus para qualquer Fantástico, e o dado Marvel que vira M em uma ação para o 6M6.
- **Teia e escudo arremessado:** novo `module/helpers/rule-updates.mjs` (lista de poderes por nome em inglês) e a nota **Regra atualizada** no cartão de uso do poder (`item.mjs`) e na ficha do poder (`item-power-sheet.hbs`). O texto do poder, que vem do conteúdo privado, não é alterado.
- **Pendência resolvida:** as expansões confirmam que a Redução de Dano protege 5 pontos por nível do **total** de dano de condições (Sturdy 2: até 10). Saiu o "PENDENTE" do código, do texto da configuração e da tabela de `docs/PENDENCIAS.md`.
- **Validador:** `npm run validate` agora conhece as chaves montadas em código das condições e das notas; os avisos de chave sem uso caíram de 73 para 46 (os 28 que sumiram eram falsos: as condições são lidas por chave montada).
- **Testes** (576 para 591, 590 passando e 1 pulado): `tests/rule-updates.test.mjs` (15): Atordoado (efeitos, texto, lembrete no cartão, Abalado intocado), nomes dos poderes com e sem acento e hífen, os números nos textos, cartão do chat e ficha do poder com e sem a nota, HTML no nome sem virar marcação, 6M6 e Fantástico no cartão da iniciativa. Três mutações (Atordoado de volta ao antigo, aviso da iniciativa removido, nota tirada do cartão) foram feitas de propósito para conferir que os testes as pegam.
- **Prévia:** `npm run preview` ganhou `item-poder-teia` e `chat-regra`.
- **A conferir no Foundry real:** a lista em `docs/PENDENCIAS.md` (nota nos poderes, aviso da iniciativa, Atordoado no token).
- **Limites conhecidos:** a Desvantagem do Atordoado e a Vantagem dos ataques contra ele são lembretes, não entram nas rolagens; a rodada bônus não é conduzida; a NA e a duração da teia e o retorno do escudo não são aplicados sozinhos; a nota só aparece em poderes com o nome em inglês da lista.
- Versão 1.12.0.

## 23. Atualização 1.13.0: condições novas

Pedido: "Vamos para o item 2 da lista", o item das condições novas do levantamento da versão 1.12.0 (Exausto, Adormecido, Corroído, Infectado e Envenenado). O Assustado (*Frightened*) também entrou, porque o Spider-Verse o traz junto (o Exausto e o Assustado são as duas condições realmente novas daquele livro; as outras vieram do X-Men e do Avengers).

**O que mudou nesta versão:**

- **Seis condições** em `CONDITIONS` (`rules.mjs`), de 14 para 20: `asleep`, `corroding`, `exhausted`, `frightened`, `infected` e `poisoned`, com ícone próprio do Foundry cada uma (um teste confere que nenhum ícone se repete), nome e texto do livro em português e inglês. O nome em português de *Corroding* é **Corroendo** (a tradução dos resumos), e não "Corroído".
- **Exausto:** o campo novo `system.exhaustion` guarda o nível (0 a 20; cada nível são 24 horas acordado). `exhaustionLevel` e `focusSurcharge` (+5 por nível) em `rules.mjs`; `payPowerCost` soma o acréscimo ao Foco do poder; `spendFocus` ganhou `extra` e `canSpendFocus` também: o limite de 5 × Rank olha só o custo do poder (exemplo do livro: Webtrapping 10 + 15 = 25 com limite 20) e o piso do Foco (nunca abaixo de 1) olha o total. O histórico mostra "Exausto +15". Desvantagem em todas as ações pelo mesmo lembrete do cartão do teste. Dormir 8 horas ou mais (`rest`) encerra a condição e avisa no chat. `setExhaustion`, `clearStaleExhaustion` e os botões **−** e **+** na aba Condições; a aba Combate mostra o acréscimo. O gancho `deleteActiveEffect` zera o nível quando o ícone do token desliga a condição.
- **Corroendo:** `dot: 5`, então entra sozinha no dano de fim de turno (soma com Em Chamas e Sangrando; a Redução de Dano protege 5 por nível no total). O texto da configuração do jogo passou a citar a condição.
- **Adormecido:** sem ações, velocidade 0 e defesas em 10 (`defenseTo10` já derrubava as defesas do Inconsciente).
- **Testes das condições:** novo campo `check` (`ability`, `tn`, `when`) em `CONDITIONS`. O botão **Rolar teste** da aba Condições (`rollConditionCheck`) rola o atributo contra a NA do livro (Assustado: Ego 13; Infectado: Resilience 12; Envenenado: Resilience 18) e o cartão já diz se passou. `announceTurnStart` avisa no chat, no início do turno, o teste do Envenenado (`combatTurnChange`, só o Narrador ativo; o gancho agora trata fim e começo de turno em separado).
- **Interface:** `conditionRows` devolve `check` e `level`; `actor-conditions.hbs` tem os botões; CSS no tema escuro (os botões novos usam o estilo dos botões das abas Combate e Histórico).
- **Testes** (591 para 622, 621 passando e 1 pulado): `tests/new-conditions.test.mjs` (31): regras em números, o exemplo do livro do Exausto, o limite que não abre exceção para o custo base, o piso com o acréscimo, poder sem custo, custo variável, gasto manual, descanso de 5 e de 8 horas, nível pela ficha e pelo ícone do token, avisos do início do turno (com nome escapado), botões de teste e de nível (clique, nome acessível, teto), textos nos dois idiomas com os números do livro, e os dois testes antigos que contavam 14 condições passaram para 20. Foram feitas 11 mutações de propósito (piso sem o acréscimo, limite contando o acréscimo, Corroendo sem dano, Adormecido sem defesa 10, Exausto sem Desvantagem, NA do veneno, poder sem o acréscimo, descanso que não cura, sono curto que cura, nível que não zera, botão de subir no teto); só a última escapou, e virou o teste do nível máximo.
- **Prévia:** a ficha de exemplo agora está Envenenada e Exausta no nível 2 (`personagem-condicoes` e `personagem-combate`).
- **A conferir no Foundry real:** a lista em `docs/PENDENCIAS.md` (ícones, aviso do início do turno, gancho do nível do Exausto, custo extra, botões).
- **Limites conhecidos:** o sistema não conta as horas acordado, não aplica o resultado dos testes de Assustado, Infectado e Envenenado (o ponto de Saúde do veneno, a fuga, o contágio, a cura) e não encerra poderes de concentração do Adormecido (o livro não diz).
- Versão 1.13.0.

## 24. Atualização 1.14.0: itens icônicos, sedes, manobras por equipe, ferramentas do Narrador e Construtor guiado

Pedido: os itens 3, 4 e 5 do levantamento da versão 1.12.0 (ferramentas do Narrador; manobras de equipe por equipe; itens icônicos e sedes) e, no meio do caminho, três pontos: "O processo de criação de personagem não está como o do vídeo", "Não tem uma descrição do que cada manobra de combate muda em status, tem que ter no mínimo o efeito que ela causa em quem faz a manobra em equipe" e "falta terminar a lista". O item 6 (Regras Solo) chegou a virar uma janela "Mesa do Solo" e saiu a pedido ("Não precisamos da mesa solo, tire tudo envolvendo ela"): nada dela ficou no código, nos textos, nos testes, nas prévias nem no pacote.

**O que mudou nesta versão:**

- **Itens icônicos** (Avengers): tipo de item `iconic` (`module/data/iconic.mjs` e ficha própria). `module/helpers/iconic.mjs` calcula o Valor de Poder (poderes menos restrições, mínimo 1), o custo em escolhas de poder (abatendo os poderes que o personagem já tem, por nível e por elemento), a origem que ocupa um lugar e o traço de dependência grátis. A Conferência da construção e o Construtor contam o custo; um equipamento escrito no formato do livro pode virar item icônico.
- **Manobras de equipe por equipe** (Avengers, X-Men, Secret Wars e Spider-Verse): `team-maneuvers-catalog.mjs` com as 45 manobras, a lista **Manobra especial** na janela e na aba Combate, o texto da especial no lugar do efeito padrão e os efeitos automáticos da Primeira Família (Karma compartilhado) e dos Thunderbolts (1 de Karma).
- **O que cada manobra muda em status**: `team-maneuver-status.mjs` dá às 54 manobras (9 padrão e 45 por equipe) uma etiqueta, para quem vale e quanto dura (textos `TeamManeuver.Status.*`, escritos para este sistema), mostrados na janela desde o rascunho e nos cartões do chat. O que dura a rodada ou a batalha e vale para os membros (ou contra quem age contra eles) vira um efeito descritivo na ficha de quem pagou (`applyManeuverEffect`), que sai pelos ganchos do combate; a Redução de Dano da defensiva continua sendo uma mudança de verdade na ficha.
- **Construtor guiado**: a linha de orientação de cada passo (`stepGuide`: o que falta, o que passou do limite), a lista de passos com os completos marcados e a exclamação no passo que estourou, o botão "Próximo: passo", e as listas de origens, ocupações, traços e tags com o começo da descrição e o que ajuda a escolher (`describeItem`; `text.mjs` com `plainText`). Fechar pelo X guarda o **rascunho** neste navegador (`builder-session.mjs`, até 30 personagens; escolhas de itens que sumiram saem com aviso), **Cancelar** pergunta antes de descartar, e criar um personagem novo abre o Construtor sozinho (configuração de cliente).
- **Sedes** (Avengers): tipo de personagem `headquarters` (`system.json`, `module/data/headquarters.mjs`, `headquarters-sheet.mjs` e `actor-headquarters-sheet.hbs`, com quatro abas). As regras puras estão em `headquarters.mjs`: Rank da equipe (média dos 6 maiores, para cima), 3 traços por Rank, TN das Medidas de Segurança, dano e os problemas da Conferência. O catálogo tem 18 traços, 18 tags e as 6 sedes do livro (`headquarters-catalog.mjs`). O intervalo (`headquarters-run.mjs`) põe o ganho na ficha do personagem (`headquarters-effects.mjs`): o Edge grátis tem um contador que cai em `rollAbility`, a cura de descanso dobra em `rest` e há o reforço da segurança. **Correção no fechamento:** numa ficha só de ver (jogador Observador), o Foundry desliga todos os campos; agora a lista e o botão da atividade do intervalo voltam a valer, porque escolher é do dono do membro e não muda a sede.
- **Ferramentas do Narrador** (Avengers, cap. 8): as regras puras ficam em `sinister-plot.mjs`, `henchmen.mjs`, `big-fight.mjs` e `disarm.mjs`.
  - **Mesa:** `sinister-plot-run.mjs` e `sinister-plot-effects.mjs` cuidam dos efeitos de uma rodada, do M forçado com `forceMarvelM` e da limpeza nos ganchos do combate. A janela vem de `narrator-tools-app.mjs`, `narrator-tools-view.mjs` e `templates/apps/narrator-tools.hbs`, e o botão fica na aba Personagens, só para o Narrador.
  - **Capangas e Grande Luta:** `henchmen-run.mjs` cria o capanga. `big-fight-run.mjs` guarda a configuração do mundo `bigFight` e cuida dos grupos, da iniciativa por lado, do dano em área e do ataque do grupo; o gancho `updateActor` baixa o Foco do grupo.
  - **Desarmar:** `disarm-run.mjs` faz a ação, e o bloco no cartão vem de `buildDisarmBlock`.
  - **Fichas:** campo `system.sinisterPlot` (pontos e equipe), o painel da Trama Sinistra (só o Narrador vê) e **Ações especiais** nas fichas de personagem e de NPC.
  - **Mudanças em código existente:** `rollAbility` ganhou `extraFlags` (o Desarmar marca o cartão) e `targets` (o ataque do grupo passa os heróis sem marcar token). O botão de dano usa os heróis acertados quando o ataque é de um grupo e ninguém está marcado. `recoveryCheck` ganhou `free` (sem pagar Karma).
- **Validador:** entende as constantes de prefixo (`const NS = "MARVEL_MULTIVERSE.BigFight"` e depois `${NS}.Chat.start` ou `${NS}.Warn.${chave}`) e os textos de resultado do Desarmar; uma chave montada com prefixo que não existe vira erro.
- **Testes** (de 622 na 1.13.0 para 979, 978 passando e 1 pulado), por arquivo:
  - itens icônicos: `iconic` (36);
  - manobras de equipe: `team-maneuver-special` (28) e `team-maneuver-status` (26);
  - Construtor: `builder-session` (14), `text` (5), `levelup` (36) e `levelup-sheet` (59);
  - sedes: `headquarters` (19) e `headquarters-sheet` (67);
  - Trama Sinistra: `sinister-plot` (26) e `sinister-plot-run` (36);
  - Desarmar, Capangas e Grande Luta: `disarm` (9), `henchmen` (13) e `big-fight` (28);
  - Ferramentas do Narrador no Foundry simulado: `narrator-tools` (29).

  Na parte de mesa das ferramentas do Narrador foram feitas 13 mutações de propósito. Duas escaparam e viraram testes: o Foco do grupo que não baixava depois do dano em área, e o dano do ataque do grupo sem alvo. Uma terceira não mudava nada, porque o vilão caído já tem 0 pontos para gastar. A correção da sede só de ver foi desfeita de dois jeitos, e o teste novo pega os dois.
- **Prévia:** `npm run preview` ganhou:
  - `narrador-trama`, `narrador-capangas`, `narrador-luta-preparar`, `narrador-luta`, `narrador-chat` e `npc-vilao`;
  - as da sede (`sede-*` e `personagem-efeitos-sede`);
  - `manobra-especial` e `personagem-efeitos-manobra`;
  - as do Construtor (`construtor-*`, com `construtor-retomado` e `construtor-estourado`).
- **A conferir no Foundry real:** a lista em `docs/PENDENCIAS.md` (janelas `ApplicationV2`, a ficha da sede com um jogador Observador, os efeitos de uma rodada no v13 e no v14, o M forçado com o Dice So Nice, o grupo com token ligado, o rascunho e a abertura automática do Construtor).
- **Limites conhecidos:**
  - Edge, Trouble, rolar de novo e a Desvantagem continuam como lembretes nos cartões, fora das rolagens.
  - As atividades de sede que viram nota, a ação e a reação extras da Trama Sinistra e o destino do item desarmado ficam com a mesa.
  - A Grande Luta não usa o rastreador de combate do Foundry.
  - Os efeitos de uma rodada criados fora de combate não saem sozinhos.
- Versão 1.14.0.

## 25. Atualização 1.15.0: janelas que não abriam e o Construtor dos vídeos

Pedido: "não ta indo, a construção não esta como esta no video que mandei, não so isso a ferramenta de narrador n vai", com um vídeo do Foundry, e "e veja esses videos de como é para ser", com os três vídeos de referência.

**O que o vídeo mostrou e a causa:**

- No vídeo, o clique em **Criar personagem** e no botão das **Ferramentas do Narrador** não abria nada, sem mensagem. As duas janelas guardavam dados num campo `state`, que a `ApplicationV2` do Foundry já tem (o estado de desenho da janela, só de leitura). A atribuição dava erro no construtor da janela, antes de ela aparecer, e o erro ficava só no console.
- Os testes não pegaram o erro porque a janela simulada não tinha esse campo. As Ferramentas do Narrador também usavam o nome de ação `tab`, que a `ApplicationV2` trata sozinha (sem `data-group` o Foundry dá erro).
- O vídeo também mostrou fichas novas com a **Edição livre** ligada. O Foundry passa por `migrateData` tanto a ficha inteira quanto as mudanças de cada `update`. A regra "ficha antiga com atributos continua livre" via os atributos no formulário da ficha e ligava a edição livre a cada campo editado.

**O que mudou:**

- **Janelas**:
  - `this.state` virou `this.snapshot` no Construtor e `this.choices` nas Ferramentas do Narrador.
  - A ação `tab` virou `switchTab` (com `data-nt-tab`), e o `close` da janela da manobra virou `dismiss`.
  - Abrir uma janela agora tem `try/catch`: o erro aparece na tela (`Warn.windowFailed`) e no console, e o próximo clique tenta de novo.
  - A barra da ficha de personagem ganhou o botão **Construtor**, como o menu do construtor dos vídeos.
- **ApplicationV2 simulada fiel** (`tests/support/fake-app-v2.mjs`), usada pelos testes do Construtor e das Ferramentas:
  - propriedades só de leitura (`state`, `rendered`, `element`, `window`, `id`, `title`, `options`, `position`, `parts`...);
  - as ações reservadas `close`, `tab` e `toggleControls`;
  - `renderParts`, que desenha cada parte e exige um elemento só.

  O teste `app-windows` abre as três janelas nela e confere que todo `data-action` do modelo, inclusive os dos pedaços incluídos, tem tratador e não é reservado. Desfazer a correção do `state` faz os três testes de abertura falharem.
- **Edição livre**: a regra de fichas antigas (Edição livre e Saúde/Foco manuais) saiu do modelo de dados e foi para `MarvelMultiverseActor.migrateData`. Ela só vale para a ficha inteira, que sempre traz `items`. O Foundry simulado agora também passa as mudanças de cada `update` por `migrateData`, como o real.
- **Construtor no desenho dos vídeos**:
  - Lista de passos: caixa quadrada com o número ou ✓, passo aberto em vermelho e selo **1** na origem e ocupação que faltam (**!** no que passou do limite).
  - Título inclinado e selos no topo (**Pontos restantes**, negativo em vermelho, **Teto** e **Escolhas restantes**).
  - Aviso só quando falta o obrigatório ou passou do limite, e a Revisão diz se está tudo certo.
  - **Suas escolhas** com X para tirar.
  - Busca e **Outra origem / Outra ocupação**: o botão escolhe o traço Extraordinary Origin ou Extra Occupation (`addBackgroundSlot`, `slotTrait`).
  - Cartões com ícone, nome em Roboto Slab, os **traços, tags e poderes** concedidos (com ícone dos poderes) e o Rank mínimo.
  - Abas **Traços** e **Tags** no passo 4.
  - Cartões de poder com conjunto, ação, custo, requisitos e "precisa de ...".
  - Atributos em faixas com letra grande, −/+, Defesa e dano.
  - Dados pessoais com codinome, nome real, marcas distintivas, personalidade e história.
  - Revisão em caixas com ícones, e só **Voltar** e **Próximo** no pé (**Descartar rascunho** aparece quando há escolhas).
  - Resumo da direita com **Orçamento** (pontos de atributo, traços extras e escolhas de poder com barras finas, mais "N escolha(s) de poder sobrando"), os números e as listas de origem, ocupação, traços, tags e poderes com ícones.
  - O CSS do Construtor foi reescrito, e as variáveis só dele são `--lu-*`. Os botões têm uma regra fraca que tira a altura, a sombra e a margem do Foundry.
- **Escolhas de poder que pagam o que passou** (`settleSwaps`): como no vídeo ("Points beyond the budget use power picks"), os pontos de atributo além do Rank e os traços além da cota usam escolhas de poder sozinhos, até o total do Rank. A janela acerta o rascunho a cada desenho, e os botões de troca saíram. Sozinhas, as trocas não contam como mudança a gravar.
- **Texto com formatação** (`text.mjs`: `richToText`, `textToRich`, `isSimpleRichText`): marcas distintivas, personalidade e história (`RICH_PERSONAL_FIELDS`) aparecem no Construtor como texto simples e voltam para a ficha como parágrafos. Um texto que já tem formatação fica só para ler.
- **Testes** (de 979 para 992, 991 passando e 1 pulado): `app-windows` (5, novo), `text-rich` (2, novo), `levelup` (39) e `levelup-sheet` (62). Este último ganhou a troca automática, Outra origem, as abas de Traços e Tags, o texto com formatação, o botão da barra e a Edição livre que não liga sozinha. O teste da Edição livre falha com a regra antiga.
- **Prévia**: as do Construtor ficaram em 1320 x 860 px.
- Versão 1.15.0.

## 26. Atualização 1.16.0: fichas prontas pelo importador

**O que mudou:**

- O arquivo de conteúdo (`mmrpg-content`, versão 3) pode trazer personagens na lista `actors`, além de `items`, ou só personagens. Cada um tem `type` (`character` ou `npc`), `name`, `folder` (subpastas, como `Core/Heróis`), `system` e a lista `items` pelo nome.
- **Itens de cada ficha** (`actorItems`): o item é copiado do mundo pelo tipo e nome, com a descrição e as regras. Um nome com nota ("Connections: Espionage") usa o item base de `from` e fica com o nome do livro. O `system` do arquivo completa a cópia (por exemplo, o elemento de um poder de Controle Elemental). O que o mundo não tem vira um item só com o nome e o ícone padrão.
- **Pastas e repetição** (`importActors`): os personagens vão para a pasta **Fichas prontas** da aba Personagens, com as subpastas do arquivo. Um personagem com o mesmo nome na mesma pasta não é criado de novo. A criação vai em lotes de 20.
- **Ordem**: quando o arquivo traz os dois, o importador cria os itens primeiro e depois os personagens, que já copiam os itens novos. A confirmação mostra as duas contagens. O aviso final diz quantos personagens foram criados e quantos itens o mundo não tinha (com a dica de apagar a pasta e importar de novo depois de importar o conteúdo).
- O botão **Importar conteúdo** aparece também na aba **Personagens** (só para o Narrador).
- **Construtor, passo Traços e tags**: com muitas escolhas, a faixa **Suas escolhas** quebra em duas ou mais linhas. A coluna do passo é flex com rolagem e deixava a faixa encolher até a altura mínima, então as escolhas da segunda linha ficavam por cima da busca e da lista. Agora nada encolhe nessa coluna (`.mm-lu-scroll > * { flex-shrink: 0 }`), e a busca e a lista descem. Vale para todos os passos com escolhas (origem, ocupação, poderes).
- **Testes** (de 992 para 998, 997 passando e 1 pulado): `importer` ganhou 5 testes. Eles cobrem só personagens, itens e personagens juntos (itens antes), cópia pelo `from`, item que falta, pasta e repetição. O Foundry simulado ganhou `Actor.createDocuments`. `sheet-design` ganhou 1 teste para a coluna do Construtor.
- Versão 1.16.0.

## 27. Atualização 1.17.0: Construtor pelo menu ⋮ e fichas prontas no compêndio, com retratos

**O que mudou:**

- **Construtor como no vídeo de referência**: a barra da janela da ficha mostra só o menu **⋮** e o fechar. O menu traz o que o Foundry punha na barra (**Configurar ficha**, **Token protótipo**) e, no personagem, **Construtor de Personagem**, **Exportar** e **Importar** (`sheetMenuEntries`, `_toggleSheetMenu`). A lista abre embaixo do ⋮ e fecha com um clique fora ou numa entrada.
- **Abrir ao criar** agora começa **desligado**: criar um personagem abre só a ficha, e o Construtor vem do menu. Quem quiser liga a configuração (cada um no seu navegador).
- **Fichas prontas no compêndio**: `importActors` cria (na primeira vez) o compêndio do mundo **Fichas prontas** (`world.mmrpg-fichas-prontas`, tipo Actor). O compêndio fica na pasta de compêndios **MMRPG Content** e é destrancado se estiver trancado. As fichas vão para pastas dentro dele: livro (com a cor de `folderColors`) e depois Heróis/Vilões. Para não repetir, o importador confere pelo índice do compêndio (nome e pasta). Sem compêndios do mundo, continua indo para a pasta Fichas prontas da aba Personagens.
- **Imagens no arquivo** (`assets`): só nomes simples com `.webp`, `.png` ou `.jpg`, sem `..`, e só data URL de imagem; o resto é recusado. O importador envia as imagens para `mmrpg-fichas-prontas/` pelo `FilePicker`, quatro por vez. Antes, confere a pasta e não reenvia a imagem que já está lá. O caminho enviado vira o `img` e o `prototypeToken.texture.src` da ficha. A imagem que não sobe não quebra a ficha: ela fica com a imagem padrão (nunca com o nome solto do arquivo), e um aviso diz quantas faltaram.
- Textos novos: `Import.PackFolder`, `Import.Uploading`, `Import.ImagesFailed`, `Import.DoneActorsPack`, `LevelUp.menuEntry`. Mudaram `Import.ConfirmActors`, `Import.MissingItems` e a dica de **Abrir o Construtor ao criar um personagem**.
- **Testes** (998 → 1002, 1001 passando e 1 pulado): o Foundry simulado ganhou compêndios do mundo (`CompendiumCollection`, pastas dentro do compêndio, índice, trava) e o armazenamento de arquivos (`FilePicker`: browse, createDirectory, upload). Os testes cobrem:
  - as fichas no compêndio, com pastas coloridas e sem repetir;
  - o caminho sem compêndios;
  - a conferência e o envio das imagens (retrato e token);
  - a falha de envio;
  - o menu ⋮ da ficha;
  - o novo padrão de **Abrir ao criar**.
- Versão 1.17.0.

**1.17.1**: o mesmo código da 1.17.0. A release `v1.17.0` foi criada antes de o código da 1.17.0 entrar na `main` e saiu com o código da 1.16.0. A 1.17.1 republica a versão certa, e quem instalou aquela release vê esta como atualização.

## 28. Atualização 1.18.0: fichas de Rank X

Segue o Secret Wars (cap. 9, Rank X): personagens sem números, só do Narrador.

**O que mudou:**

- **Dados**: `system.rankX` em personagem e NPC, com:
  - `enabled`;
  - `infinite` (falso = falível);
  - `roundDamage`;
  - `behavior` (comportamento padrão).
- **Números** (`rank-x.mjs`, `applyRankXNumbers`): com o Rank X ligado, atributos 20, defesas 30, multiplicador de dano x10, testes fora de combate +20 e Iniciativa 20. Os números entram depois dos efeitos e antes das condições (Inconsciente ainda derruba as defesas para 10). Os valores gravados não mudam: desligar o Rank X volta aos números da ficha. Personagem com Rank X não trava no Construtor.
- **Saúde, Foco e dano** (`vitals.mjs`):
  - dano não baixa a Saúde nem o Foco; o de Saúde soma no dano da rodada, e o histórico registra;
  - com **Limited Omnipotence**, passar de 308 na rodada manda um aviso ao chat, uma vez;
  - curar não faz nada;
  - gastar Foco não baixa a reserva: no modo falível o limite é 100 por vez, e no infinito não há limite.
- **Rolagem** (`actor.rollAbility`): no modo infinito não rola; o chat diz que o Narrador decide.
- **Rodada nova**: o gancho `updateCombat` zera o dano da rodada dos Rank X que estão no combate (`resetRankXRound`, só o Narrador ativo).
- **Ficha** (personagem e NPC):
  - o Rank mostra X, e a Saúde e o Foco mostram ∞;
  - os atributos ficam sem edição: o campo vai desligado, então o formulário não grava o 20 por cima do valor guardado;
  - a ficha de personagem esconde a barra do Construtor;
  - o novo quadro **Rank X** (`actor-rank-x.hbs`) traz os modos, o dano da rodada (com /308 e o aviso de queda), as listas de poderes narrativos, limitações e itens, e o comportamento padrão.
- **Menu ⋮**: o Narrador tem **Transformar em Rank X** e **Voltar ao Rank normal** (personagem e NPC). Ligar o Rank X também liga a edição livre.
- **Ferramentas do Narrador**: a nova aba **Rank X** tem o nome, a origem de Rank X do mundo (pelo nome ou pela pasta "Patamar X"/"Rank X") e **Criar ficha de Rank X** (`createRankX`: NPC no modo Rank X, com a origem e o que ela concede). A aba também lista as fichas de Rank X do mundo.
- **Fichas prontas**: os 14 seres de Rank X do Secret Wars agora são NPCs no modo Rank X, com as limitações (como poderes de limitação) e os itens narrativos na ficha.
- **Testes** (1002 → 1014, 1013 passando e 1 pulado): `rank-x.test.mjs` (12 testes) cobre:
  - os números do modo falível;
  - a trava do Construtor;
  - o dano e os 308;
  - o Foco;
  - a rolagem no modo infinito;
  - a rodada nova;
  - criar com a origem;
  - o menu;
  - as duas fichas;
  - a aba das Ferramentas.
- Versão 1.18.0.

## 29. Atualização 1.19.0: aba Ataques e Foco extra

Pedido: uma parte da ficha como a do Demiplane, só com as ações de ataque, mostrando quanto cada uma gasta e, nos poderes que aceitam mais Foco, deixando gastar mais para melhorar o resultado.

**O que mudou:**

- **Aba Ataques** (`actor-attacks.hbs`, depois de Poderes): uma linha por ataque, com:
  - o teste (bônus do atributo e a Defesa do alvo que ele precisa vencer);
  - o dano (M × multiplicador + atributo; arma com o bônus de multiplicador dela) e se vai na Saúde ou no Foco;
  - o tipo, a ação, o alcance e a marca de Edge ou Trouble do poder;
  - o custo em Foco;
  - o botão **Atacar** (Shift + clique pergunta o bônus e a NA, como no resto da ficha).
  
  Entram os dois ataques básicos (golpe desarmado, de Corpo a Corpo, e arremesso/à distância, de Agilidade), as armas e os poderes de ataque. A lista de ataques saiu da aba Combate. A ficha de NPC mostra o mesmo quadro (numa janela estreita, o teste, o dano e o Foco descem para uma segunda linha).
- **Foco extra** (`focus-boost.mjs`): nos poderes de custo "X ou mais de Foco" em que mais Foco muda o resultado, a linha traz o campo do Foco, do mínimo do poder até 5 × Rank (Rank X falível: 100). Enquanto o jogador digita, a linha mostra o dano previsto e o que o Foco faz. As regras seguem o texto de cada poder:
  - **ataques** (Elemental Blast, Supernova, Bolts of Balthakk, Focused Strike, Focused Fury, Furious Attacks, Smash e qualquer poder cujo texto diga "+1 no bônus de dano para cada 2 de Foco"): +1 no dano a cada 2 de Foco gastos;
  - **Anger**: a cada 10 de Foco, +15 no dano de Corpo a Corpo e −2 em Lógica. Vira um efeito na ficha, que soma no dano de Corpo a Corpo e baixa a Defesa de Lógica. O −2 nos testes de Lógica fica escrito no efeito, para a ficha não gravar o valor alterado. Usar de novo troca o efeito;
  - **Brace for Impact**: ignora 1 de dano à Saúde por ponto de Foco (o cartão diz quanto);
  - **Do This All Day**: recupera 2 de Saúde por ponto de Foco (aplica sozinho);
  - **Healing Hands** e **Soothing Touch**: o alvo recupera 1 de Saúde ou de Foco por ponto (o cartão diz quanto).
  
  Esses quatro e o Anger ficam num quadro à parte na aba, **Outros poderes de Foco variável**, com o botão **Usar**.
- **Pagamento** (`payPowerFocus` em `vitals.mjs`): com o valor da ficha, não pergunta; abaixo do mínimo vale o mínimo, e o limite de 5 × Rank e o acréscimo do Exausto continuam valendo. Sem o valor (usar o poder pela lista de Poderes ou pela barra de macros), pergunta como antes. Itens antigos do mundo sem os campos novos usam o mínimo da tabela.
- **Rolagem e dano**:
  - o bônus vai na rolagem (`flags.mmrpg.roll.damageBonus` e `focusSpent`) e no texto do cartão ("Foco 20: +10 no dano");
  - o cartão do poder mostra o Foco gasto e o efeito;
  - o cartão de dano soma o bônus de Foco e o bônus de dano dos efeitos (novo campo `system.abilities.<atributo>.damageBonus`) e escreve a conta ("+ bônus 10", com a origem de cada bônus).
- **Mighty, Accuracy, Discipline e Brilliance** (`powerAbilityBonus` em `rules.mjs`): o nível do poder agora soma no multiplicador de dano e nos testes fora de combate do atributo (Corpo a Corpo, Agilidade, Ego e Lógica). Antes ficava só no texto, e a ficha do Capitão América (Sam Wilson) mostrava Corpo a Corpo +5 fora de combate e dano M × 4, quando o livro dá +6 e M × 5.
- **Conferência do Capitão América (Sam Wilson)** (Cataclysm of Kang, p. 181), contra o livro:
  - batem Rank 4, Karma 4, Saúde 90 com Redução −4, Foco 120, atributos e Defesas, traços, tags e biografia;
  - faltavam seis poderes do Shield Bearer, cortados na leitura da página: Brace for Impact, Do This All Day, Hurled Shield Bash, Hurled Shield Block, Hurled Shield Deflection e Shield Deflection;
  - a leitura das colunas de poderes foi corrigida (pedaços de coluna a menos de 90 pt agora se juntam), e os quatro livros escaneados foram lidos de novo;
  - com isso, 25 fichas ganharam poderes que estavam faltando (Black Ant, Hulk (Professor Hulk), Mister Negative, várias versões do Homem-Aranha e outras).
- **Fichas prontas**: cada poder e arma do arquivo leva os campos de ataque e de Foco do compêndio (atributo, Defesa, tipo de dano, Edge, custo de Foco, custo variável). Assim a aba Ataques funciona mesmo quando os itens do mundo vieram de um compêndio antigo, sem esses campos.
- **Testes** (1014 → 1027, 1026 passando e 1 pulado): `focus-boost.test.mjs` (13 testes) cobre:
  - quais poderes melhoram com Foco e o que cada um faz;
  - a faixa do Foco;
  - o pagamento com e sem o valor da ficha;
  - o bônus na rolagem e no cartão de dano;
  - o Anger como efeito;
  - a cura do Do This All Day;
  - os dados da aba;
  - as duas fichas;
  - o botão Atacar;
  - o Mighty e os outros três no multiplicador.
- Versão 1.19.0 (com a conferência das fichas prontas, §30).

## 30. Conferência das 499 fichas prontas

Pedido: verificar todas as fichas, procurar os erros e corrigir.

**Como foi conferido:**

- **Números**: cada ficha foi importada no Foundry simulado e os valores que o sistema calcula foram comparados com os impressos no livro: atributos, Defesas, testes fora de combate, Saúde, Foco, Redução de Dano, Karma, Iniciativa e velocidades (estas, nos dois livros em PDF com texto).
- **Multiplicadores de dano**: no Livro Básico, comparados com o quadro de Dano de cada ficha. 121 de 128 batem. Das 7 diferenças, 6 são o bônus da arma própria (escudo do Capitão América, garras dos Wolverines, Mjolnir dos Thors, bastão do Demolidor), que o livro soma no quadro e o sistema soma no ataque com a arma; a outra é a Emma Frost, com dois valores por causa da forma de diamante.
- **Itens**: as páginas escaneadas foram lidas uma segunda vez, e os nomes de poderes, traços e tags que aparecem em lista e faltam na ficha foram conferidos na página.
- **Páginas com diferença**: olhadas uma a uma (cerca de 70).

**Erros encontrados e corrigidos no arquivo de fichas:**

- **Poderes faltando**:
  - Karnak (todos os 16 poderes);
  - Hobgoblin (Banging Heads e Clobber);
  - Rek-Rap, Growing Man e Gorgon (Jump 1);
  - Spider-Man (Earth-6160) (Disguise);
  - Ghost-Spider (Multiversal Travel);
  - Supergiant (Mind Interrogation);
  - Wasp (Grow 1);
  - Silver Surfer e Crimson Surfer (Flight 2, da prancha).
- **Poderes dos itens icônicos** (o quadro vermelho do Avengers e dos livros seguintes): agora entram na ficha. Exemplo: Kid Juggernaut ganha Mighty 3 e Sturdy 2 do Shard of the Crimson Gem; com isso o Corpo a Corpo fica ×6 e +8, como no livro.
- **Traços e tags**: Tinkerer ganhou Villainous (e foi para Vilões); Captain Mar-Vell ganhou Extra Occupation.
- **Origens e ocupação**: Hood (Magic: Sorcery), Tony Stark e Iron Man (Earth-1610) (High Tech: Battle Suit), Terrax (Outsider).
- **Atributos**: Rocket Raccoon (Agilidade 5, não 6) e Wolfsbane (Corpo a Corpo 3, não 4). A leitura agora desconta o Mighty/Accuracy/... do teste fora de combate antes de comparar com o quadro.
- **Karma**:
  - o máximo ficava 0 nas fichas fora do automático;
  - vilões com o "—" lido como 7 ficaram com Karma 0;
  - fichas com Karma 0 impresso (Cole North, Inhuman Royal Guard, Logos, Ghost Rider (Robbie Reyes), Hulk) ficaram com 0.
- **Iniciativa com Vantagem**: nos livros escaneados o "E" de "+3E" saía como outro dígito ("+32") e a Vantagem se perdia (91 fichas).
- **Tamanho**: o traço Big, Small ou Unusual Size agora define o tamanho (Lizard, Venom (Earth-1048), Terminus, Symbiote Dragon e outros, 16 fichas).
- **Corrida**: nas fichas fora do automático a Corrida ficava 5 seja qual fosse a Agilidade; agora é 5 + 1 a cada 5 de Agilidade. Isso também acerta o Voo, o Salto e o resto.

**Corrigido no sistema:**

- Mighty, Accuracy, Discipline e Brilliance no multiplicador e nos testes fora de combate (§29).
- Spider-Sense, Brawling, Evasion, Integrity e Wisdom nas Defesas (`applyDefensePowers` em `rules.mjs`).
- A importação cria o efeito de tamanho (`size-effect.mjs`, o mesmo da ficha).
- Escalada, Natação e Salto básicos usam a Corrida com Speed Run.
- O Voo de quem é normalmente Grande ou Pequeno segue o traço Unusual Size (`flightSizeAdjust` em `movement.mjs`).

**Resultado**: das 485 fichas com números (as 14 de Rank X não têm), 432 batem em tudo com o livro. Nas outras 53:

- **erros do próprio livro**, em que a ficha segue a regra:
  - Defesas que não batem com o atributo: Black Panther (T'Challa), Captain Britain, Nemesis, Warpath, Ultron-5;
  - poderes de Defesa que o livro não aplicou: Sabretooth, Sif, Tigra;
  - Odin: Grande sem o −1;
  - testes fora de combate um ponto acima: Hammerhead, Captain America of the Railways, Blindspot;
  - Baron Khonshu: Iniciativa +8 com Vigilância 7;
- **números de forma alternativa** (Emma Frost, M, The Stepford Cuckoos);
- **armaduras desligadas**: Black Widow (Earth-1610), as do Iron Man, High Evolutionary, Teen Immortus, Whiplash;
- **leituras ruins do OCR** em que a ficha está certa (conferidas na página);
- **velocidades de poderes temporários** que o livro soma: Stilt Steps em Groot, Mister Fantastic, Ms. Marvel e Skrull; Body Sheet; Lockheed (Pequenino).

**Testes**: 1029 (1028 passando e 1 pulado). Novos:

- as Defesas com os poderes;
- o Voo com o tamanho natural;
- o efeito de tamanho na importação;
- Escalada com Speed Run.

**1.19.1**: o mesmo código da 1.19.0. A release `v1.19.0` foi criada antes de o código da 1.19.0 entrar na `main` e saiu com o código da 1.18.0. A 1.19.1 republica a versão certa, e quem instalou aquela release vê esta como atualização.

## 31. 1.19.2: Conferência das fichas prontas, Battle Ready e regras de construção

O vídeo da 1.19.1 mostrou o Construtor e a Conferência no Captain America (Sam Wilson) e no Agent Anti-Venom. Eram seis problemas:

1. **Traços demais em quase toda ficha pronta.** A Conferência dizia "Traços escolhidos: 10; o limite é 4" no Anti-Venom, e o mesmo aviso aparecia em 484 das 485 fichas. A ficha importada não traz a marca de concessão, então os traços da origem e da ocupação contavam como escolhidos. Agora, sem a marca, o traço que tem o nome de um traço concedido por uma origem ou ocupação da própria ficha não gasta escolha (`grantChecker` em `sheet-data.mjs`). A comparação ignora a nota, o que vem depois de ":" e a pontuação: "Anathema: Extreme Heat" bate com "Anathema", e "Symbiotic Spider-Blinder" com "Symbiotic Spider Blinder". Cada concessão cobre um item só.
2. **Foco 90 no Construtor e 120 na ficha.** Battle Ready dá +30 de Foco ("Add +30 Focus", Livro Básico, cap. 6), e o sistema não somava. As 103 fichas do livro com o traço têm Foco = Vigilância x 30 + 30. Agora `traitFocusBonus` em `rules.mjs` entra:
   - no cálculo automático;
   - no Foco inicial de personagem novo;
   - no resumo do Construtor.

   O resumo parte do máximo que a ficha tem quando o cálculo automático está desligado (`poolPreview`). Concluir o Construtor com Saúde ou Foco cheios mantém a reserva cheia.
3. **A Conferência abria o Construtor em "Rank 4 → 5".** O Rank sugerido sobe quando a construção está completa, e isso valia também para a Conferência. Agora a Conferência abre no Rank atual, a não ser que haja um rascunho guardado. O botão **Subir de Rank** continua sugerindo o próximo.
4. **Rascunho guardado sem mudança nenhuma.** O Rank sugerido contava como mudança: abrir e fechar a janela guardava um rascunho, e o Construtor avisava "Rascunho guardado" e depois "Rascunho retomado". Agora `hasUserChanges` ignora o Rank que o próprio Construtor sugeriu.
5. **Poderes da origem de graça.** O Livro Básico, p. 51, diz: "Note that the powers listed here do not come for free. When creating a character, these powers must be picked first." O sistema contava esses poderes como concedidos, e o Vampire do livro ficava com 0 de 8 escolhas de poder. Agora eles entram sozinhos e gastam escolha de poder. Traços e tags da origem e da ocupação continuam de graça, e poderes que uma ocupação ou uma forma concede também.
6. **Poderes numerados.** O livro diz que um número maior substitui os de baixo e que, para pegá-lo, é preciso ter pegado os anteriores. Por isso as fichas do livro listam só o nível mais alto. O sistema fazia duas coisas erradas:
   - acusava "Shield 3: falta Shield 2" e "Flight 2: falta Flight 1";
   - contava Mighty 3 como uma escolha só.

   Agora um nível maior cumpre o pré-requisito do menor (`impliedPowerNames`) e cada nível gasta uma escolha (`impliedLevelPicks`). A nota entre parênteses também deixou de atrapalhar: "Elemental Protection 2 (20 points to shatter)" cumpre "Elemental Protection 1".

Ao conferir as 485 fichas, mais três coisas apareceram:

- **Bônus temático com poder de dois conjuntos.** Crushing Grip é de Martial Arts e Super-Strength, e o sistema contava só o primeiro. O Brawn do livro usa Super-Strength e Tactics, mas o sistema via quatro conjuntos. Agora vale o menor número de conjuntos que cobre os poderes. Isso vale também para a regra de Special Training, que aceita o poder se algum dos conjuntos dele for permitido.
- **Poderes exclusivos de item icônico.** Reduced Focus, Stackable, Uru, Swingline e os outros 30 poderes do conjunto "Itens Icônicos" são propriedades do item, que o dono paga com o Valor de Poder. Eles não contam mais como escolhas do personagem nem como conjunto (`isIconicOnlyPower`). O Captain America (Sam Wilson) tinha 20 escolhas usadas de 17; agora tem 18 de 18, como na p. 181 do Cataclysm of Kang.
- **Escolha de poder que vira ponto ou traço.** O Construtor já pagava, com as escolhas de poder que sobram, os pontos de atributo além do orçamento e os traços além da cota. A Conferência da ficha não pagava. Exemplo: o Spider-Man tem 22 pontos no Rank 4 e usa 17 das 19 escolhas, ou seja, troca 2 escolhas por pontos. Agora a ficha faz a mesma conta (`settledSwaps` em `rules.mjs`, usada pelos dois).
- **Fichas prontas**: as 101 fichas com Battle Ready cujos números agora batem com o cálculo automático passaram para o automático. Os números não mudam: a comparação das 491 fichas antes e depois não achou diferença em Saúde, Foco, Karma, Iniciativa, Defesas, velocidades ou tamanho. A diferença é que Saúde e Foco passam a acompanhar os atributos no Construtor.

### Conferência de todas as fichas

Depois dessas correções, a conferência das 485 fichas (as 14 de Rank X não têm números) mostrou mais regras do livro que faltavam e erros de leitura das fichas. Cada aviso restante foi comparado com a página do livro.

**Regras novas no sistema:**

- **Surprising Power.** O traço "can ignore rank and origin requirements" do poder que escolhe (Livro Básico, cap. 6); os poderes de pré-requisito continuam valendo. O sistema lê o poder no texto do traço:
  - "Surprising Power (Elemental Barrage)";
  - "Surprising Power (2): Elemental Barrage, Supernova";
  - "Surprising Power (2): Brilliance 3 and 4".

  Cardiac, Electro, Speed Demon, Trapster, Zsaji, Magma e outros usam o traço para ter poderes acima do Rank. Ele também libera o poder na regra de Special Training (Echo e Red Wolf).
- **Traço tomado duas vezes.** "Extraordinary Origin (2)" e "Extra Occupation (2)" valem duas cópias, para as vagas de origem e ocupação e para a cota de traços (Captain America (Bucky Barnes), Forge, Builder, Spider-Woman e outros).
- **Item icônico nas fichas prontas.** Três mudanças:
  - Os poderes que o quadro do item icônico dá (o Mighty 4 do Mjolnir, o Sturdy 2 do capacete do Kid Juggernaut) chegam com a marca `mmrpg.granted: "iconic"`. Eles não gastam escolha: o dono paga o item.
  - O Tech Reliance ou Magic Item Reliance de quem tem um "Iconic Item" vem de graça, como já valia para o tipo Item icônico.
  - A regra de Special Training não acusa o poder "Iconic Item".
- **Poder dado por uma nave ou um traje.** Os de Teleportation do Cable vêm da Graymalkin II ("As long as he remains in contact with his ship"). Esses poderes chegam com `mmrpg.granted: "item"` e também não gastam escolha. O importador passa adiante só essa marca.
- **Pré-requisitos dos poderes dados.** Poderes que vieram de forma, item ou ocupação, ou da lista da origem, não conferem pré-requisito, como no Construtor.

**Fichas corrigidas** (conferidas na página):

- **Origem ou ocupação que a leitura perdeu:**
  - Weapon X Wolverine (High Tech: Cybernetics e Mutant);
  - Stormborn (Mutant e Mythic: Asgardian);
  - Terrax (Alien e Weird Science: Power Cosmic);
  - Thor of Higher Avalon (Law Enforcer).
- **Poder que a leitura perdeu:** Suppressive Fire do H.E.R.B.I.E. (Security Unit).
- **Nome:** Spider-Man (Miles Morales) (Earth-1048). A leitura dizia Earth-10438.
- **Poderes e traços partidos ou cortados pela leitura:**
  - a arma icônica do Cloak ("The Cloak (Can imprison...)"), que tinha virado dois poderes;
  - as armas icônicas de Doctor Octopus, Queen Goblin, Silence, Crimson Surfer e Silver Surfer;
  - as Signature Weapons de Corsair, Nikki, Spector, Victorious e Kraven the Hunter (Last Son of Kraven);
  - Flight 1 e Elemental Ricochet "(adjacent)" dos Fenris Twins. Com isso, o Voo deles passou a 15, como no livro;
  - "Sturdy 1 (rock and ash forms only)" da Volcana;
  - "Unusual Size (Huge; reach 5)" da Madame Monstrosity;
  - "Big (Reach 2)" em 18 fichas;
  - "Tech Reliance" (Ghost-Spider e Queen Goblin);
  - os Surprising Power da Magma, com a hifenização do PDF;
  - palavras partidas no fim da linha ("All-Black", "Opti-Blaster").
- **Flight 2 das pranchas** do Crimson Surfer e do Silver Surfer ("Grants Flight 2"): passou a vir do item.

Os números das fichas não mudaram, fora o Voo dos Fenris Twins. A comparação das 499 fichas com a 1.19.1 achou só essa diferença em Saúde, Foco, Karma, Iniciativa, Defesas, velocidades e tamanho.

**Resultado nas 485 fichas com números**:

| Conferência | 1.19.1 | 1.19.2 |
|---|---|---|
| Fichas sem nenhum aviso | 1 | 465 |
| Traços acima da cota | 484 | 0 |
| Pré-requisitos | 1059 | 13 (em 9 fichas) |
| Pontos acima | 104 | 0 |
| Poderes acima | 24 | 10 |
| Origens ou ocupações acima | 10 | 2 |

As 20 fichas que ainda têm aviso foram conferidas uma a uma. O aviso está na própria ficha do livro:

- Rank abaixo do que o poder pede, sem Surprising Power (Colossus, Juggernaut, Thing e Ultron têm o traço para o Sturdy 4 e passam):
  - Bulldozer (Wrecking Crew) com Sturdy 3;
  - Nova (Rich Rider) com Sturdy 4;
  - Frog-Man com Jump 1;
  - Lockheed com Flight 2;
  - Bruce Banner com Brilliance 2 e Uncanny 2.
- Poder sem o seu pré-requisito:
  - Devil Dinosaur com Quick Toss sem Mighty;
  - Scarlet Witch com Boost Powers sem Bump Power;
  - Enchantress com Hex Bolt e Jinx sem a tag Chaotic;
  - Spider-Man (Miles Morales) (Earth-1048) com Webtrapping sem Webgrabbing.
- Duas origens sem Extraordinary Origin: Black Priestess e The Stepford Cuckoos.
- Uma ou duas escolhas a mais:
  - Clea, Doctor Doom, Sub-Mariner (Namor) e Vampire;
  - Ghost-Spider (Spider-Verse), Symbiote (Unbonded), Tony Stark, Bruce Banner, Valeria Richards e May Parker.

Antes, só 102 fichas fechavam as escolhas de poder exatas. Agora são 412, sem contar as que usam menos do que podem.

**Testes**: 1043 passando e 1 pulado. Novos:

- poder numerado: pré-requisito e custo por nível (Colossus fecha 16/16);
- poder exclusivo de item icônico de graça (Captain America (Sam Wilson) fecha 18/18);
- bônus temático com poder de dois conjuntos (Brawn);
- poder da origem gastando escolha;
- poder de ocupação de graça;
- ficha importada sem marcas (Anti-Venom: 4 de 4 traços);
- Battle Ready no cálculo automático e no resumo do Construtor;
- Foco cheio depois de concluir;
- a Conferência no Rank atual;
- o Rank sugerido não guardar rascunho;
- a ficha pagar pontos com escolhas de poder;
- Surprising Power (Rank, origem e Special Training);
- traço "(2)";
- marca de concessão no importador e na conta;
- Tech Reliance com item icônico.

## 32. 1.19.2: token no tamanho do personagem

O tamanho já mudava Defesas, alcance, Corrida e dano. O efeito de tamanho também tinha alterações em `prototypeToken.width/height`, mas um efeito ativo não chega ao token que já está no mapa, nem ao token criado depois: o Foundry cria o token pelos dados gravados do modelo, não pelos preparados. O token, na prática, não mudava.

Agora `helpers/token-size.mjs` ajusta o token pela regra do Livro Básico (cap. 7, Resize): "Apply a character's size multiplier to ... the number of spaces they occupy"; "A huge-size character ... occupies a cube that is 5 spaces on a side".

| Tamanho | Lado do token |
|---|---|
| Microscopic a Little | 0,5 (dividem o espaço; o menor que o Foundry aceita) |
| Small, Average, Big | 1 ("They still occupy a single space") |
| Huge | 5 |
| Gigantic | 20 |
| Titanic | 80 (com o teto padrão, 20) |
| Gargantuan | 320 (com o teto padrão, 20) |

Como funciona:

- **Quando muda**: o personagem ajusta o token sozinho depois que muda o próprio tamanho ou um efeito ou item dele. Isso cobre o efeito de tamanho da ficha, uma forma que mude `system.size` e o Grow.
- **O que muda**: o token modelo e os tokens vinculados em todas as cenas; num token sem vínculo, só ele.
- **Posição**: o token cresce e encolhe pelo centro, em espaços inteiros. Assim, ida e volta (1 → 5 → 20 → 1) devolve o token ao lugar. Em grade hexagonal, o token não sai do lugar.
- **Token mexido à mão**: só muda o token que está no tamanho que o sistema pôs da última vez (marca `mmrpg.tokenSize`) ou no padrão 1. Um token que o Narrador redimensionou fica como está.
- **Fichas prontas**: o importador já cria o token no tamanho. Hoje são 4 Huge (5 × 5), 4 Gigantic (20 × 20) e 1 Little (0,5).
- **Configurações** (Narrador): "Token acompanha o tamanho do personagem" (ligado) e "Maior token" (padrão 20; com 320, segue o livro).
- Saíram as alterações de token dos efeitos de tamanho, que não tinham efeito.

**Testes**: 1047 passando e 1 pulado. Novos (`tests/token-size.test.mjs`):

- lado por tamanho e teto;
- modelo e tokens vinculados;
- token mexido à mão;
- ida e volta pelo centro;
- token sem vínculo;
- grade hexagonal;
- recurso desligado;
- Little.

## 33. 1.19.3: token sem vínculo também acompanha o tamanho

Ao preparar o teste da 1.19.2, apareceu um caso que ficou de fora. O padrão do Foundry é o token sem vínculo com o personagem (o sistema não liga "Vincular dados do ator"). Na 1.19.2, esse token não mudava quando o tamanho mudava na ficha do personagem do mundo: só o token modelo mudava.

Agora, no personagem do mundo, também mudam os tokens sem vínculo que seguem o personagem, ou seja, os que não têm efeitos próprios nem um tamanho próprio. O token sem vínculo herda os efeitos do personagem, inclusive o de tamanho. Um token sem vínculo com efeitos próprios fica com o tamanho dele, e um efeito posto nele muda só ele, como antes.

**Testes**: 1047 passando e 1 pulado. `tests/token-size.test.mjs` agora cobre o token sem vínculo que segue o personagem e o que tem efeitos próprios.

