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
