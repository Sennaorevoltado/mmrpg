# Marvel Multiverse RPG (não oficial) para Foundry VTT, em português do Brasil

Sistema de fãs para jogar **Marvel Multiverse RPG** no [Foundry VTT](https://foundryvtt.com), com ficha de personagem e de NPC, itens (poderes, traços, tags, origens, ocupações, armas, equipamentos e **formas**: armaduras, formas alternativas e transformações) e a rolagem **d616**, tudo em português do Brasil. Também tem a interface em inglês.

É uma adaptação, em português e para o Foundry v13 e v14, do sistema de [mjording / Rollbones Projects](https://github.com/mjording/marvel-multiverse) (licença MIT). Veja [NOTICE](NOTICE) e [LICENSE](LICENSE).

> Projeto de fãs. Não tem relação com a Marvel Entertainment, LLC, com a The Walt Disney Company nem com seus parceiros. **Este sistema não traz regras nem textos dos livros.** Para jogar você precisa dos livros oficiais.

## Instalar

No Foundry, em **Sistemas de Jogo > Instalar Sistema**, cole no campo "URL do Manifesto":

```
https://github.com/Sennaorevoltado/mmrpg/releases/latest/download/system.json
```

Compatível com Foundry **v13 e v14**. As fichas usam a API de janelas antiga do Foundry (ApplicationV1), que a v13 e a v14 ainda aceitam, mas que o Foundry marcou como obsoleta e pretende remover na v15.

## O que a ficha faz

- **Atributos** com os nomes em inglês, como no Marvel: Melee, Agility, Resilience, Vigilance, Ego e Logic (as iniciais formam MARVEL), com a Defesa (10 + valor) e o bônus de teste fora de combate calculados.
- **Saúde, Foco, Karma e Corrida calculados** a partir dos atributos e do Rank (veja "Ficha automática" abaixo), com redução de dano, velocidade (corrida, escalada, natação, salto, voo etc.), iniciativa (Vigilância) e manobra de equipe.
- **Multiplicador de dano** de cada atributo de ataque (igual ao Rank).
- Abas de **Atributos**, **Ataques**, **Combate**, **Condições**, **Formas**, **Equipamento**, **Biografia**, **Efeitos** e **Histórico**. Poderes, traços e tags ficam na aba Atributos; origem e ocupação, na Biografia. Criar e subir de Rank é no **Construtor de Personagem** (menu **⋮** da barra da janela ou o botão do cabeçalho da ficha).
- **Codinome e Nome real**: o cabeçalho tem os dois campos. O **Codinome** é o nome do personagem no Foundry (diretório, token, rolagens e chat); o **Nome real** fica só na ficha e no Construtor.
- **Tamanho**: ao escolher o tamanho, a ficha cria o Efeito Ativo correspondente (Defesa, alcance, movimento, multiplicador de dano). O **token acompanha o tamanho** (Livro Básico, cap. 7: o personagem ocupa um cubo com o multiplicador de tamanho de lado). Huge ocupa 5 × 5 espaços e Gigantic 20 × 20. Big e Small continuam num espaço só; Little e menores ficam com meio espaço. O token cresce e encolhe pelo centro e muda junto o token modelo e os tokens do personagem em todas as cenas. Isso inclui os tokens sem vínculo, que são o padrão do Foundry; só não muda um token que tem efeitos próprios. Isso vale também quando o tamanho muda por uma forma (Grow, por exemplo). Um token que o Narrador redimensionou à mão fica como está. As fichas prontas já chegam com o token no tamanho. Nas configurações dá para desligar o recurso e mudar o teto do lado do token: o padrão é 20, porque o Titanic (80) e o Gargantuan (320) do livro cobririam o mapa.
- **Origem e Ocupação**: escolha numa lista (passos 2 e 3 do Construtor) ou arraste para a ficha; ela cria os traços, tags e poderes que concede. Traços e tags não gastam escolhas; os poderes que a origem lista gastam escolhas de poder, como manda o Livro Básico (p. 51: "the powers listed here do not come for free").
- Clique no nome de um atributo para rolar o teste; clique em um poder, arma ou equipamento para mostrar o cartão no chat e, se o item tem um atributo de ataque, rolar. **Shift + clique** abre antes a janela **Rolar com opções** (bônus situacional e NA, veja "A rolagem d616").
- **Construtor de Personagem**: personagens novos nascem com Rank, atributos, poderes, traços e tags **travados** na ficha, e tudo isso se escolhe num passo a passo de oito etapas, com o resumo do personagem ao lado (veja "Construtor de Personagem" abaixo). A conferência das regras acontece antes de gravar, e o botão **Conferência** do cabeçalho diz se a ficha está dentro delas.
- Itens da ficha podem ser arrastados para a barra de macros.
- **Sedes** (Expansão Avengers): a base da equipe é um tipo de personagem próprio, com traços, tags, equipe, intervalo e dano (veja "Sedes" abaixo).
- **Ferramentas do Narrador** (Expansão Avengers, cap. 8): **Pontos de Trama Sinistra**, **Capangas** e **Grande Luta** numa janela que só o Narrador abre, e a ação **Desarmar** na ficha de todos (veja as seções abaixo).
- **Visual escuro**: janela cinza-azulada, painéis com etiqueta vermelha inclinada, abas inclinadas, Rank em vermelho, Karma em amarelo e barras de Saúde (vermelha) e Foco (azul). Vale para as fichas de personagem, NPC, itens e para as janelas do Construtor de Personagem e da manobra de equipe. No cabeçalho ficam as **Ações rápidas**: abrir a manobra de equipe, recuperar Saúde, recuperar Foco, descansar e dormir.
- **Acessibilidade**: todo campo tem nome para leitor de tela (clicar no rótulo foca o campo), as imagens têm texto alternativo, e as abas e os botões em forma de link (editar, apagar, rolar) entram na ordem do Tab e respondem a Enter e Espaço.

### Ficha automática

Personagens novos já nascem no modo automático (a caixa **Calcular Saúde, Foco e Karma** na ficha liga e desliga). NPCs e fichas antigas, que já têm Saúde e Foco digitados, continuam manuais até você ligar a caixa.

- **Saúde máxima** = Resiliência x 30 e **Foco máximo** = Vigilância x 30 (mínimo 10 cada), mais 30 de Foco com o traço **Battle Ready** (Livro Básico, cap. 6). O resumo do Construtor mostra os mesmos números da ficha, e Saúde e Foco cheios continuam cheios depois de concluir. O 30 é o multiplicador da mesa (Configurações do Jogo > "Multiplicador de Saúde e Foco"). **Karma** = Rank (heróis). **Corrida** = 5 + 1 a cada 5 de Agilidade.
- **Pontos de atributo** (5 x Rank, teto 3 + Rank, mínimo -3), **escolhas de poderes** (4 x Rank; um poder numerado gasta uma por nível, então Mighty 3 sozinho vale 3 e cumpre o pré-requisito Mighty 2) e de **traços** (Rank), **bônus temático** (um poder de dois conjuntos conta no conjunto que o personagem já usa; os poderes exclusivos de item icônico, como Stackable e Uru, não contam como escolha nem como conjunto), o traço **Surprising Power** (libera Rank e origem do poder que nomeia) e o traço tomado duas vezes ("Extraordinary Origin (2)") e **pré-requisitos** (Rank, poderes, tags, traços, origens) são conferidos no **Construtor** (passo **Revisão** e botão **Conferência** do cabeçalho), com avisos em português do que passou do limite. A lista de poderes do Construtor mostra o que está disponível, o que já tem e o que está bloqueado e por quê.
- **Formas e efeitos**: o cálculo acompanha o valor final do atributo (uma armadura que sobe Resiliência sobe a Saúde máxima).
- **Sturdy N** dá Redução de Dano de Saúde N.
- **Mighty, Accuracy, Discipline e Brilliance N** somam N no multiplicador de dano e nos testes fora de combate de Corpo a Corpo, Agilidade, Ego e Lógica (vale em toda ficha, automática ou não).
- **Defesas como no livro**: **Spider-Sense** dá +2 na Defesa de Agilidade; **Brawling**, **Evasion**, **Integrity** e **Wisdom** deixam usar outra Defesa contra um tipo de ataque, e a ficha mostra a maior das duas (Brawling: Agilidade fica com a de Corpo a Corpo, se for maior; Evasion: o contrário; Integrity: Ego com a de Lógica; Wisdom: Lógica com a de Ego).
- **Velocidades pelos poderes**: **Speed Run** (Corrida x Patamar; fora de combate x3, nível 2 x50), **Speed Swim**, **Flight** (Voo = Patamar x Corrida; fora de combate x3, nível 2 x50), **Jump 1 a 3**, **Wallcrawling**, **Webgliding**, **Webslinging**, **Levitation** e os itens **Glider** e **Swingline** mudam as velocidades da ficha sozinhos; o Voo, o Planar, o Balanço e a Levitação aparecem quando o poder está na ficha. Poderes que afetam velocidade não se acumulam (regra do livro): o Voo e os outros modos partem da Corrida normal. Escalada, Natação e Salto básicos são metade da Corrida, a de Speed Run se houver (como nas fichas do livro). O Voo não segue o tamanho (Resize); quem é normalmente maior que o Médio voa como Grande (+1 na Corrida) e quem é menor, como Pequeno (−1), pelo traço Unusual Size. O número entre parênteses é a velocidade fora de combate.
- **Velocidades editáveis**: clique em qualquer velocidade e digite o valor que quiser (um poder temporário, uma armadura pesada, uma regra da mesa). A ficha guarda só a diferença para o valor calculado, então o ajuste continua valendo se a Agilidade, o Patamar ou os poderes mudarem. Para voltar ao automático, apague o campo. Poderes que só valem enquanto estão ligados (como Stilt Steps) não entram na conta: use o campo.

Aba **Combate**: botões de **dano**, **cura**, **gastar Foco** (limite de 5 x Rank por vez, nunca abaixo de 1) e **gastar Karma**; **Recuperação** (gasta 1 de Karma, teste de Resiliência ou Vigilância NA 10, recupera dado Marvel x Rank, em dobro no Fantástico; se o personagem está inconsciente ou desmoralizado, um aliado pode pagar o Karma, veja "Karma" abaixo), **descanso** por horas e **restaurar tudo**. Saúde abaixo de 1 liga **Inconsciente**, no negativo igual ao máximo liga **Morto**; Foco em 0 liga **Desmoralizado** e no negativo igual ao máximo liga **Abalado** (e desligam sozinhas ao recuperar). Poderes com custo de Foco gastam o Foco ao serem usados. Em **Ações especiais** fica o botão **Desarmar** (veja "Desarmar" abaixo); na ficha de NPC ele aparece logo abaixo dos atributos.

Aba **Ataques** (como a aba de ações de ataque do Demiplane): uma linha por ataque, com o teste (bônus e a Defesa do alvo), o dano (M × multiplicador + atributo, e se vai na Saúde ou no Foco), o tipo, a ação, o alcance, a marca de Edge e o custo em Foco, e o botão **Atacar** (Shift + clique pergunta o bônus e a NA). Entram o golpe desarmado, o arremesso, as armas e os poderes de ataque; na ficha de NPC, o mesmo quadro fica abaixo dos atributos. Nos poderes de custo "X ou mais de Foco" em que mais Foco melhora o resultado, a linha tem o campo do **Foco**, do mínimo do poder até 5 × Rank, e mostra na hora o dano previsto:

- **Elemental Blast, Supernova, Bolts of Balthakk, Focused Strike, Focused Fury, Furious Attacks e Smash**: +1 no dano a cada 2 de Foco gastos. O cartão de dano já soma e mostra de onde veio o bônus.
- **Anger**: a cada 10 de Foco, +15 no dano de Corpo a Corpo e −2 em Lógica. Vira um efeito na ficha (apague quando a raiva acabar).
- **Brace for Impact** (ignora 1 de dano à Saúde por Foco), **Do This All Day** (recupera 2 de Saúde por Foco, sozinho), **Healing Hands** e **Soothing Touch** (o alvo recupera 1 de Saúde ou de Foco por Foco): ficam no quadro **Outros poderes de Foco variável**, com o botão **Usar**.

Usar o poder pela aba Poderes ou pela barra de macros continua perguntando quanto Foco gastar.

Aba **Condições**: as 20 condições do livro ligam e desligam como efeitos de status (também pelo ícone do token). **Em Chamas**, **Sangrando** e **Corroendo** tiram 5 de Saúde no fim do turno (só quem é Narrador aplica, no combate do Foundry). **Atordoado** segue a regra nova das expansões (veja "Regras que as expansões mudaram" abaixo), não a do Livro Básico. As seis condições novas das expansões (veja "Condições novas" abaixo) trazem o texto do livro e, as que pedem teste, um botão que rola o atributo certo contra a NA do livro.

Aba **Histórico**: registro de rolagens, dano, cura, Foco, Karma, condições e descanso (guarda os últimos 200). **Arquivo do personagem**: exporta a ficha inteira (dados, itens, efeitos, formas ligadas, histórico) em JSON e importa de volta em outra ficha ou outro mundo.

Pontos que o livro deixa em aberto estão em [docs/PENDENCIAS.md](docs/PENDENCIAS.md): o sistema usa a leitura mais provável e o Narrador pode mudar o que for configurável.

### Construtor de Personagem

Como no vídeo de referência, o Construtor abre pelo menu **⋮** da barra da janela da ficha: **Configurar ficha**, **Token protótipo**, **Construtor de Personagem**, **Exportar** e **Importar** (a barra mostra só o **⋮** e o fechar). O botão do cabeçalho da ficha (**Criar personagem**, **Completar construção** ou **Subir de Rank**, conforme o estado) também abre. É uma janela com oito passos, que cobrem o que o Livro Básico pede na criação (Cap. 5: Rank, antecedentes, atributos, poderes e dados do personagem), mais o conceito e a revisão. O desenho segue o construtor dos vídeos de referência. À esquerda ficam os passos, cada um com o seu resumo embaixo (um ✓ quando está completo e um selo vermelho no que ainda falta escolher); no meio, o passo; à direita, o **resumo do personagem ao vivo**: o **orçamento** (pontos de atributo, traços extras e escolhas de poder, com quantas escolhas sobram), Saúde, Foco, Karma, Iniciativa, Corrida, Tamanho, a tabela de atributos e as listas de origem, ocupação, traços, tags e poderes, com ícones.

1. **Conceito e Rank**: **codinome** e **nome real** (o passo só fica completo com os dois), imagem, o **conceito em uma frase** (*high concept*) e o Rank de destino (do atual até o teto), com a tabela do livro em cada Rank (pontos de atributo, escolhas de poder, traços e teto de atributo). O **teto de Rank** (*rank cap*, padrão 6) limita até onde o personagem sobe.
2. **Origem**: **Suas escolhas** no alto (com um X para tirar), a busca, o botão **Outra origem** e um cartão por origem, com os **traços, tags e poderes** que ela concede (traços e tags não gastam escolhas; os poderes entram primeiro e gastam escolhas de poder) e o Rank mínimo. Cabe uma origem (clicar em outra troca a escolhida), mais uma por traço **Extraordinary Origin**: o botão **Outra origem** escolhe esse traço (ele gasta uma escolha de traço).
3. **Ocupação**: igual à origem; cabe uma, mais uma por traço **Extra Occupation** (botão **Outra ocupação**).
4. **Traços e Tags**: duas abas, **Traços** e **Tags**, cada uma com as suas escolhas, busca e "só os disponíveis". Um traço por Rank; tags não gastam escolha.
5. **Atributos**: botões −/+ (ou digite) para distribuir 5 pontos por Rank, com teto de 3 + Rank e mínimo de −3; cada atributo mostra a Defesa e o dano base. No alto, os selos **Pontos restantes** (fica negativo, em vermelho, quando passa), **Teto** e **Escolhas restantes**. Os **pontos extras** (uma origem que sobe de Rank, por exemplo) somam ao total.
6. **Poderes**: **Suas escolhas** no alto; a lista segue os conjuntos do livro e cada cartão diz o conjunto, a ação, o custo e o que o poder requer; os bloqueados dizem o que falta ("precisa de Accuracy 1 · precisa de Rank 2") e os que dependem de uma escolha do Narrador ficam marcados como narrativos. Há busca, filtro por conjunto e "só os disponíveis".
7. **Dados Pessoais**: codinome e nome real (os mesmos do passo 1), gênero, tamanho, altura, peso, olhos, cabelo, marcas distintivas, equipes, base, personalidade e história (os campos do livro; os mesmos da aba Biografia). Marcas, personalidade e história são texto com formatação na ficha: o Construtor os edita como texto simples, e um texto que já tem formatação (negrito, lista...) fica só para ler aqui e muda na aba Biografia.
8. **Revisão**: mostra tudo o que vai mudar e as concessões das origens. **Nada é gravado antes de Concluir.** Estourar pontos, escolhas de poder ou de traço trava o botão; sobrar pontos ou escolhas deixa concluir (o que sobrou fica para outro dia, é só abrir o Construtor de novo).

**Escolhas de poder que sobram**: o que passar do orçamento sai das escolhas de poder sozinho, uma por uma (Cap. 7, *Extra Power Picks*): cada ponto de atributo além dos do Rank e cada traço além da cota usam uma escolha de poder, até o total de escolhas do Rank. O passo avisa ("2 ponto(s) de atributo além do orçamento são pagos com escolhas de poder") e o resumo mostra quantas escolhas ainda sobram para poderes, traços ou pontos. Só passa do limite (e trava o **Concluir**) o que nem as escolhas de poder cobrem.

**Passo a passo guiado**: um aviso no alto do passo diz o que falta quando é obrigatório ("Escolha uma origem na lista.") ou quando algo passou do limite; nos outros casos, os selos do topo já dizem quanto falta. A Revisão diz se tudo segue as regras. A lista de passos marca os completos com ✓, põe um selo **1** na origem e na ocupação que faltam e um **!** no passo que passou de um limite, mesmo quando você está em outro. **Voltar** e **Próximo** ficam no pé (a dica do Próximo diz para onde vai). Nos cartões, o ícone de informação mostra a descrição maior e o que ajuda a escolher (exemplos, Rank mínimo, limitação ou restrição).

**Rascunho**: fechar a janela pelo X ou pelo Esc com escolhas que ainda não foram aplicadas **guarda o rascunho** neste navegador (um por personagem, até 30 personagens), e a próxima abertura do Construtor continua de onde parou. Uma escolha guardada cujo item não existe mais (ou que a ficha já tem) sai, com um aviso. **Descartar rascunho** (no pé, quando há escolhas) pergunta antes de descartar e apaga o rascunho. Quando a janela se redesenha (mudar de passo, escolher algo), o foco do teclado volta ao mesmo botão ou campo.

**Abrir ao criar**: desligado por padrão (criar um personagem só abre a ficha, e o Construtor vem do menu **⋮**). Quem quiser que ele abra sozinho ao criar um personagem novo (Rank 1, sem itens e com os atributos em 0) liga em Configurações do Jogo > **Abrir o Construtor ao criar um personagem** (cada usuário escolhe no próprio navegador).

Ao concluir, o sistema grava o nome, o Rank, o conceito, os atributos e os dados pessoais, cria os itens na ficha (origem e ocupação trazem o que concedem, como ao soltar na ficha) e anota no **Histórico**.

**Conferência**: o botão ao lado do Construtor fica verde ("tudo certo") ou amarelo (com o número de avisos; a dica lista cada um) e abre o Construtor direto na Revisão, no Rank atual (quem sobe de Rank é o botão **Subir de Rank**). Como no Construtor, ponto de atributo ou traço além da cota é pago com as escolhas de poder que sobram. Nas fichas importadas, que não marcam o que veio da origem e da ocupação, os traços com o nome de um traço que elas concedem não gastam escolha. Abrir e fechar o Construtor sem mexer em nada não guarda rascunho.

**Editar livremente**: o botão ao lado liga a edição direta (Rank, atributos, criar e apagar poderes, traços e tags na própria ficha). **Travar de novo** volta ao Construtor. Fichas que já existiam (e as importadas) continuam livres: só personagens criados a partir desta versão começam travados. NPCs nunca travam. A trava vale para a ficha; macros e módulos que mexem direto nos dados não são barrados. O Construtor só **adiciona** poderes, traços e tags: para tirar um, use **Editar livremente**.

### A rolagem d616

A rolagem é `{1d6, 1dm, 1d6} + atributo`: o dado do meio é o **dado Marvel** (o 1 vale como "M" e conta 6, o **Sucesso Fantástico**). No cartão do chat:

- **Edge** e **Trouble**: dois botões pequenos embaixo de cada dado rolam aquele dado de novo e ficam com o melhor (Edge) ou o pior (Trouble) resultado. No dado Marvel o "M" é o melhor resultado possível. Edges e troubles se **empilham** (Livro Básico): o mesmo dado pode receber vários, um de cada vez. Cada um deixa uma etiqueta (▲ Edge ou ▼ Trouble, com ★ se foi pago com Karma) e os resultados que saíram aparecem riscados no canto do dado. Um Fantástico Supremo (6, M, 6) é sucesso automático e **ignora Trouble**. Só quem fez a rolagem e o Narrador podem usar. Edge e Trouble que se anulam o Narrador decide: o sistema não anula sozinho.
- **Rolar com opções** (Shift + clique no atributo, no poder ou na arma): uma janela pergunta o **bônus situacional** (soma ou subtrai do total; aparece na conta do cartão) e a **NA** (dificuldade, opcional). Com a NA, o cartão diz **Sucesso** ou **Falha** e acompanha Edge e Trouble (o total muda). O Fantástico Supremo (6, M, 6) é sucesso automático. Em branco, rola como sempre. Cancelar não rola e, num poder com custo, não gasta Foco.
- **Acerto ou Erro contra a Defesa**: num ataque (Melee, Agility, Ego ou Logic) feito com alvos marcados (tecla T), o cartão lista cada alvo com **Acerto** ou **Erro**, comparando o total com a Defesa do **mesmo atributo** do alvo. Um **poder** pode mandar outra Defesa no campo **Contra a defesa de** (um ataque de Ego contra a Defesa de Agilidade, por exemplo): o cartão passa a conferir essa. Igualar a Defesa acerta. Quem vê o número da Defesa é o Narrador e o dono do alvo; os outros jogadores só veem o resultado. É só informativo: o Narrador decide e o botão **Dano** continua igual.
- **Dano**: calcula `dado Marvel x (multiplicador - redução de dano do alvo) + atributo`, em dobro no Fantástico; se a redução deixa o multiplicador abaixo de 1, não há dano nenhum (regra do Livro). Usa o dado Marvel que vale na rolagem agora, depois de Edge ou Trouble. O cartão de dano mostra a conta inteira, inclusive o dobro do Fantástico. Se houver alvos marcados (tecla T), mostra um resultado por alvo. O sistema mostra o número no chat e, no botão **Aplicar** do cartão, tira a Saúde do alvo (confirme o resultado antes). Se algo falhar, o erro aparece na tela.

### Karma

No cartão de rolagem (e na aba Combate) o Karma segue o Livro Básico. Cada personagem gasta **no máximo 1 Karma por teste** (o Trouble que o alvo dá conta para o alvo, separado).

- **Karma: Edge** (botão no cartão, de quem fez a rolagem): gasta 1 Karma, escolhe qual dado re-rolar (sugere o pior) e fica com o melhor. O cartão mostra quem já gastou Karma naquele teste.
- **Alvo: Trouble** (botão no cartão, só o Narrador): o alvo gasta 1 Karma e o atacante re-rola o **melhor** dos dados dele e fica com o pior. O Narrador escolhe quem gasta (os tokens marcados; sem marcação, os personagens dos jogadores). Não vale contra o 6, M, 6.
- **Recuperação com Karma não aceita Karma** para re-rolar: o cartão dela não mostra os botões.
- **Dar Karma…** (aba Combate, só o Narrador): dá Karma a este personagem ou a todos os dos jogadores, com o motivo (boa interpretação, salvar ou ajudar alguém, discurso inspirador, frase de efeito, traço desafiador). O Karma pode passar do padrão; **Ganhar 1** faz o mesmo para 1 ponto.
- **Boa noite de sono** (Dormir 8 h): o Karma volta ao padrão (Rank, só para heróis). O que passava disso some.
- **Ajuda de aliado na recuperação**: se o personagem está **inconsciente ou desmoralizado**, o botão de Recuperação pergunta quem gasta o Karma. O aliado gasta 1 Karma (e a ação dele; o sistema não controla isso) e o teste usa o atributo de quem se recupera.

Regras de outros livros, só valem para quem usa:

- **Bad Karma e Karma emprestado** (Spider-Verse): quem tem o traço **Weird** (ou "Estranho") pode gastar mais de 1 Karma no mesmo teste e, sem Karma, pegar emprestado até o Rank por dia. Cada ponto extra ou emprestado cria 1 de **Bad Karma**. O Karma ganho (inclusive o do sono) paga Bad Karma antes, 1 por ponto. A ficha mostra o Bad Karma e o emprestado de hoje; o botão **Cobrou −1** tira 1 de Bad Karma quando o Narrador cobra uma consequência (Fantástico de falha, tecnologia que falha: o Narrador decide, o sistema não rola isso).
- **A Primeira Família** (Secret Wars, Rally nível 2): ligue **A Primeira Família** em Configurações do Jogo durante a batalha. Quem ficou sem Karma gasta 1 Karma do colega que tem mais. Desliga sozinha quando o combate acaba. Vale para quem o usuário pode controlar (o Narrador sempre).

### Manobra de equipe

Segue o Livro Básico (Combate, Manobras de equipe). O botão com o ícone de grupo nas **Ações rápidas** do cabeçalho (e o botão **Abrir** da aba **Combate**, onde ficam o **tipo** e o **nível** que o personagem costuma usar) abre a janela da manobra.

1. **Reunir a equipe**: quem vai chamar a equipe escolhe o tipo (ofensiva, defensiva ou reagrupar) e o nível (a lista mostra o custo, por exemplo "2 (10 de Foco)") e aperta **Reunir a equipe**. O chat recebe um cartão com o botão **Abrir**.
2. **Entrar**: cada jogador abre o cartão, escolhe um personagem dele em **Entrar com** e aperta **Entrar**. A janela mostra Rank, Foco, Karma e o que cada membro paga; o **X** tira um membro (o dono tira o próprio personagem, e quem chamou a equipe tira qualquer um).
3. **Ativar**: com pelo menos 2 membros que consigam pagar e o nível dentro do que o **Rank médio** permite (1-2 nível 1, 3-4 nível 2, 5-6 nível 3), quem chamou a equipe (ou o Narrador) aperta **Ativar manobra**. Cada membro paga o Foco do nível (5, 10 ou 15); quem não consegue (Foco baixo demais ou acima de 5 x Rank) gasta **1 de Karma**; quem não consegue nenhum dos dois fica de fora e não recebe os benefícios. Se a cobrança falhar no meio (a ficha de um membro foi apagada, por exemplo), o que já foi cobrado **volta** (com uma linha no Histórico) e a manobra não ativa.

**O que muda em status**: a janela (desde o rascunho) e os cartões do chat mostram, para cada manobra (as nove padrão e as 45 por equipe), o que ela muda em quem participa e paga: uma etiqueta (Edge, Rolar de novo, Redução de Dano, Ação extra, Aliado...), para quem vale (cada membro que pagou, um membro, os oponentes ou a cena), quanto dura (a rodada, a batalha, cerca de uma hora, até o fim da aventura ou na hora) e o custo por membro. É o que justifica o Foco (ou o Karma) de cada um.

Depois da ativação:

- **Defensiva**: o sistema põe na ficha de quem pagou um efeito de uma rodada com **Redução de Dano de Saúde** 2, 4 ou 8. Ele não soma com outra Redução de Dano (vale a maior) e sai sozinho quando a rodada passa ou o combate acaba.
- **O que dura a rodada ou a batalha** e vale para os membros (ou contra quem age contra eles), como o Edge da ofensiva ou o Trouble contra a equipe do reagrupar, vira um **efeito na ficha** de cada membro que pagou, com a descrição, e sai quando a rodada passa ou o combate acaba. Esses efeitos descrevem: o sistema **não aplica** o Edge, o rolar de novo nem o Trouble nas rolagens (use os botões do cartão).
- **O resto** (um aliado que entra na cena, fuga, recuperação, avanço...) fica só no cartão do chat: a mesa aplica.

**Uma manobra por batalha**: quem pagou fica travado até o combate acabar (a trava mora no combate), e a janela mostra "Já usou nesta batalha". Sem combate ativo a manobra ainda funciona, mas a trava e o fim do efeito não funcionam sozinhos (o cartão avisa).

Como os jogadores só mexem nos próprios personagens, **o Narrador precisa estar conectado**: o pedido do jogador vai por socket e o cliente do Narrador aplica (entrada, saída, ativação e a cobrança de Foco). Quem fez o pedido é o usuário que o próprio Foundry informa, não o que vem escrito dentro do pedido: um jogador não ativa, desfaz nem mexe na reunião de outro se passando pelo Narrador. O sistema **não confere** a distância de 5 casas entre os membros, nem que a ativação seja no começo de uma rodada, nem a troca de tipo uma vez por dia; a janela lembra essas regras.

**Manobras de equipe por equipe** (Avengers, X-Men, Secret Wars e Spider-Verse): na janela e na aba **Combate** existe uma lista **Manobra especial** com as 45 manobras de equipe das expansões. Escolher uma delas troca o tipo e o nível pelos da própria manobra (o custo em Foco e o Rank médio exigido seguem o nível dela) e o cartão do chat mostra o texto da manobra **no lugar** do efeito padrão. Uma especial defensiva não aplica a Redução de Dano padrão. Alguns efeitos são aplicados sozinhos: a **Primeira Família** liga o Karma compartilhado (só quando há combate, e ele desliga no fim) e os **Thunderbolts** dão 1 de Karma a quem pagou. As manobras marcadas "uma vez por aventura" só têm a nota no cartão: o sistema não controla o uso.

### Regras que as expansões mudaram

Algumas regras do Livro Básico foram atualizadas nos livros seguintes. O sistema segue a versão nova:

- **Atordoado** (Spider-Verse, X-Men, Avengers, Secret Wars): os poderes de concentração terminam; o personagem tem **Desvantagem em ação padrão e em reação** e **nenhuma ação de movimento** (a velocidade vai a 0), mas ainda usa poderes de ação padrão ou reação; ataques contra ele têm Vantagem; dura 1 rodada, salvo indicação em contrário. O Livro Básico dizia "sem ações". A Desvantagem aparece como lembrete no cartão do teste (os botões de Edge e Trouble continuam à mão); a Vantagem dos ataques contra ele fica só no texto da condição. **Abalado** continua como no Livro Básico (sem ações).
- **Redução de Dano e condições** (X-Men, Secret Wars, Avengers): cada nível de Redução de Dano de Saúde protege 5 pontos por turno do dano de condições, no total (Sturdy 2 protege de até 10). Já era assim na ficha; agora o livro confirma.
- **Iniciativa Fantástica suprema** (Avengers, Secret Wars, Solo): quem tira **6M6** na iniciativa pode virar o dado Marvel em M em uma única ação de teste da rodada bônus. O cartão da iniciativa avisa da **rodada bônus** (qualquer Fantástico) e do **6M6**. O sistema não conduz a rodada bônus nem marca isso no rastreador de combate.
- **Teia** (Spider-Verse, cap. 10) e **escudo arremessado** (Secret Wars e Avengers): o texto desses poderes vem do arquivo de conteúdo e ainda diz a regra antiga. Por isso a ficha do poder e o cartão de uso mostram uma nota **Regra atualizada** ao lado dele, sem mexer no seu conteúdo. Teia (*Webcasting*, *Webgrabbing*, *Webtrapping*): NA para escapar ou romper **16** (não 20), reforço de +2 por ação extra até 22, enredar de novo exige 10, toda teia dura 1 hora, e arma cortante dá Vantagem para rompê-la. Escudo (*Hurled Shield Bash*, *Hurled Shield Block*, *Hurled Shield Deflection*, *Rico-Shield*): o escudo volta no início do próximo turno de quem o arremessou. Os números são só avisos; a ficha não rola a NA da teia nem leva o escudo de volta sozinha.

### Condições novas

Spider-Verse, X-Men e Avengers acrescentam seis condições, todas na aba **Condições** e no ícone de status do token:

- **Exausto** (Spider-Verse, Avengers): Desvantagem em todas as ações (aparece como lembrete no cartão do teste) e **+5 de Foco por nível** no custo de todo poder que custa Foco. Cada nível são 24 horas a mais acordado (ou outra influência exaustiva); o nível sobe e desce pelos botões **−** e **+** da própria condição (no 0 ela desliga). O acréscimo **ignora o limite de gasto por vez** (o limite vale só para o custo do poder), mas o Foco continua sem poder ficar abaixo de 1. A aba Combate avisa o acréscimo. **Dormir 8 horas ou mais** pelo botão de descanso encerra o Exausto. O botão de gastar Foco à mão não leva o acréscimo, porque não é um poder.
- **Corroendo** (Spider-Verse): 5 de Saúde no fim de cada turno, somando com Em Chamas e Sangrando (a Redução de Dano protege 5 por nível, no total).
- **Adormecido** (X-Men, Avengers): sem ações, velocidade 0 e todas as defesas em 10 (ataques corpo a corpo acertam sozinhos, no texto). O texto traz como acordar.
- **Assustado** (Spider-Verse): botão **Rolar teste: Ego (NA 13)**; falha paralisa por 1 rodada, sucesso foge, Fantástico acaba o medo (o Narrador aplica o resultado).
- **Infectado** (Spider-Verse): botão **Rolar teste: Resilience (NA 12)**, a NA padrão da infecção (varia com a doença; para outra NA use o Shift + clique no atributo). O texto resume o contágio, o ar e o resfriado.
- **Envenenado** (Spider-Verse): no início do turno de quem está envenenado o chat avisa o teste (**Resilience, NA 18**, sem ação), e a condição tem o botão para rolá-lo. Falha: 1 de Saúde; Fantástico: o veneno sai. O sistema não tira o ponto de Saúde sozinho.

### Formas: armaduras, formas alternativas e transformações

Na aba **Formas** da ficha (e num bloco da ficha de NPC) ficam as formas do personagem, em três listas: **Armaduras**, **Formas alternativas** e **Transformações**. O botão **+** de cada lista pergunta o **nome**, a **categoria** e o **nome do token**, cria a forma e já abre a ficha dela para você preencher; você também pode arrastar uma do diretório de Itens. O ícone de **copiar** faz uma cópia desligada, boa para formas parecidas (as elementais, por exemplo): copie e mude só o que difere.

- **Ligar e desligar:** o ícone de liga/desliga da linha (ou clicar no nome, ou usar a forma pela barra de macros). Só uma forma de cada categoria fica ligada: ligar outra armadura desliga a anterior; uma armadura e uma transformação podem estar ligadas juntas. A forma ligada fica destacada, com o selo "Ligada".
- **Ao ligar,** o sistema aplica um Efeito Ativo na ficha com as alterações da forma e cria os poderes, traços e tags que ela concede (marcados como "da forma"). **Ao desligar,** tira o efeito e só esses itens (o que o personagem já tinha continua). Itens repetidos em duas formas ligadas não são duplicados.
- **Ficha da forma** (editar o item), em três abas:
  - *Forma:* categoria, **Rank** (não altera, **pelo menos** X, ou **soma** X), **Emprestada** (concede os itens, mas não muda Rank nem valores), se o dano sofrido acompanha o corpo quando a Saúde ou o Foco máximos mudam, retrato, imagem e **nome do token** para usar enquanto a forma estiver ligada (por exemplo "Homem de Gelo"), restrições e descrição.
  - *Valores:* uma tabela, como uma mini-ficha: uma linha para cada atributo (valor e bônus de Defesa) e para Saúde máxima, Foco máximo, redução de dano, velocidade de corrida e Iniciativa. Preencha só o que a forma muda e deixe o resto em branco. Em cada linha escolha **Somar**, **Definir como**, **Pelo menos**, **No máximo** ou **Multiplicar**. A Defesa de cada atributo, a Saúde, o Foco, a Corrida e o Karma acompanham sozinhos Resistência, Vigilância, Agilidade e Rank. Para um campo que não está na tabela existe o bloco recolhido **Avançado**, com o caminho do campo.
  - *Concessões:* poderes, traços e tags. Arraste itens do diretório para a aba ou digite o nome (`Nome (nota)` põe uma nota; num poder elemental a nota pode ser o elemento).
- **Saúde e Foco:** se a forma muda o máximo, o dano sofrido acompanha (40 de 50 de Saúde, uma armadura de +20, vira 60 de 70; ao desligar, volta a 40 de 50).
- **Imagens e nome do token:** ao ligar, troca o retrato, a imagem do token e o nome do token (inclusive de tokens já na cena); ao desligar, devolve os originais. O nome do personagem na ficha não muda (o cabeçalho mostra "Forma ligada: ..."), e um token que você renomeou à mão não é mexido.
- **Chat:** cada troca de forma mostra um aviso com o Rank antes e depois e o que foi ganho ou perdido. O Narrador pode desligar o aviso em Configurações do Jogo (opção "Avisar formas no chat").
- Forma copiada, arrastada para outra ficha ou importada **sempre chega desligada**. Apagar uma forma ligada desliga antes. Editar uma forma ligada refaz o efeito e as concessões.

A forma **não** muda a rolagem sozinha: ela muda os números da ficha (Rank, atributos etc.), e as rolagens usam esses números.

### Itens icônicos

Segue a Expansão Avengers. O tipo de item **Item icônico** guarda a **origem**, os **poderes** e as **restrições** do item escritos como o livro os escreve (uma linha, separada por ponto e vírgula, por exemplo `Mighty 2; Healing Factor; Weapon (Range: Reach)`), a **posse** (dono ou emprestado) e a **dependência** (tecnologia ou magia). A ficha do item mostra na hora o **Valor de Poder** (poderes menos restrições, mínimo 1; um poder numerado conta um por nível), o tipo de cada restrição (Access, Challenging, Obvious, Unattached ou Use) e avisa quando o item quebra uma regra do livro (nenhum poder, mais de 3 restrições, dois tipos iguais fora Obvious, poder repetido).

- **Custo:** o dono gasta tantas escolhas de poder quanto o Valor de Poder, abatendo os poderes que já tem (por nível e por elemento), no mínimo 1. Quem só empresta não gasta nada. O custo entra na **Conferência da construção** e no **Construtor**.
- **Origem e traço grátis:** a origem do item ocupa um lugar de origem se o personagem ainda não tem a mesma, uma versão específica dela ou (no caso de Special Training) qualquer outra; o traço **Tech Reliance** ou **Magic Item Reliance** vem de graça e não gasta escolha de traço.
- **Na ficha:** a aba **Equipamento** tem a lista **Itens icônicos** com o valor, o custo e a posse de cada um. Clicar no nome mostra o item no chat. Um **equipamento** do conteúdo importado que traz origem, poderes e restrições no formato do livro ganha o botão de varinha **Converter em item icônico** (o equipamento sai da ficha e o item icônico entra; os que só dizem "Veja X" usam os poderes do item citado). Fora de uma ficha a conversão não apaga o original.
- O poder antigo **Iconic Item: nome** de um item que já está na ficha como item icônico não é contado duas vezes.

### Sedes

Segue a Expansão Avengers. O tipo de personagem **Sede** tem ficha própria, com quatro abas: **Traços e tags**, **Equipe**, **Intervalo** e **Dano e notas**.

- **Traços e tags**: os 18 traços do livro (Arsenal, Biblioteca, Cozinha, Enfermaria, Medidas de Segurança...) e as 18 tags (Aconchegante, Localização Secreta, Móvel...). Cabem **3 traços por Rank da equipe**; as Medidas de Segurança podem ser escolhidas até 3 vezes, e cada vez conta um traço. As tags não têm limite, mas as que o livro proíbe juntas ficam bloqueadas na lista. Cada traço e cada tag aceitam uma anotação (para um traço único que o livro não traz, escolha o mais parecido e descreva a diferença).
- **Sedes do livro**: um clique aplica uma das seis sedes da expansão (Avengers Academy, Avengers Mansion, Avengers Tower, Champions Mobile Bunker, Helicarrier e West Coast Avengers Compound). Troca os traços, as tags, o financiamento e o Rank da equipe (que fica anotado); a equipe, o dano e os textos continuam.
- **Equipe**: arraste personagens para a ficha ou escolha na lista. O **Rank da equipe** é a média dos Ranks dos membros (só os 6 maiores contam), arredondada para cima; dá para anotar outro. A aba guarda o financiamento (tipo e quem paga) e avisa quando nenhum membro tem a tag Rich, Patron ou Powerful (a sede vira ocupação irregular).
- **Intervalo**: o Narrador começa o intervalo na ficha da sede. Cada membro escolhe **uma** atividade de um traço que a sede tem e paga **1 de Karma**; o dono do personagem escolhe (para isso, dê aos jogadores permissão de **Observador** na sede) e o Narrador pode escolher por qualquer membro. O ganho vai para a ficha do personagem, como efeito, e dura até o próximo intervalo:
  - **Edge grátis** nos primeiros testes de um atributo na próxima missão (Cozinha, Biblioteca, Estande de Tiro, Sala de Recreação, Sala de Situação; o Centro de Treinamento, nos ataques). Quantos testes sai de 1d6; o cartão da rolagem lembra do Edge (aplique no botão) e o contador cai a cada teste;
  - **cura de descanso e de sono em dobro**: Saúde pela Enfermaria e Foco pelo Consultório de Terapia;
  - **reforço das Medidas de Segurança**: +2 no TN por personagem que reforça;
  - as outras atividades ficam como nota no cartão do chat.

  Com prisioneiros nas celas e ninguém vigiando, o cartão avisa do teste de fuga (TN 20). O Narrador encerra o intervalo.
- **Medidas de Segurança**: o TN para vencê-las é 15 na primeira escolha, +2 a cada escolha a mais e +2 por personagem que reforçou no intervalo, no máximo 25.
- **Dano**: conta em rodadas de batalha com super-poderes. A sede fica seriamente danificada com uma rodada por traço e é destruída com o dobro; reparar leva uma semana por rodada. Sede destruída não faz intervalo.
- **Conferência**: a ficha avisa o que foge do livro: traços acima do permitido, tags que não convivem, Localização Isolada sem Doca, Garagem, Hangar ou Teleporte, sede Móvel (o Narrador monta o perfil de veículo dela), prisioneiros sem Celas de Contenção e falta de financiamento.

### Desarmar

Segue a regra das expansões (Spider-Verse e Avengers), que substitui a de atacar um objeto que outro personagem segura. O botão **Desarmar** (aba **Combate**, em **Ações especiais**, e na ficha de NPC) abre uma janela com o atributo do ataque (**Melee** ou **Agility**) e cinco perguntas: se você já agarrou o alvo (o Trouble some), se outro personagem o agarrou (mais um Trouble), se o item é icônico (não se destrói), se é uma arma montada ou se está preso ao corpo do alvo (nesses dois casos a ação não vale e o sistema avisa sem rolar).

O cartão da rolagem lembra quantos Troubles usar (nos botões do cartão) e, com o alvo marcado (tecla T), diz o que acontece em cada um: errou, o alvo larga o item numa casa vizinha ou, no **Fantástico**, o item é destruído; no Fantástico corpo a corpo você pode pegá-lo em vez de destruí-lo; um item icônico só cai. Sem alvo marcado, o cartão diz o que acontece se acertar. Pegar e preparar de novo um item largado pede uma ação. O Desarmar não tem botão de dano.

### Ferramentas do Narrador

Segue a Expansão Avengers (cap. 8). O botão **Ferramentas do Narrador**, no topo da aba **Personagens**, só aparece para o Narrador e abre uma janela com quatro abas: Trama Sinistra, Capangas, Grande Luta e **Rank X** (veja abaixo).

**Trama Sinistra**: vilões (personagens com a tag **Villainous**) ganham até **1 ponto por Rank**. A aba lista os vilões, mostra os pontos com os botões − e +, **Encher (1 por Rank)** e o nome da **equipe de vilões**: vilões com o mesmo nome de equipe juntam os pontos (há uma caixa para gastar só os do próprio vilão). Um vilão inconsciente não gasta nem deixa a equipe gastar. A ficha de NPC (e a de personagem com a tag) tem o mesmo painel, que só o Narrador vê, com o botão **Gastar pontos…**; um NPC sem a tag mostra o botão **Marcar como vilão**. Os efeitos da tabela do livro, com o custo:

- **Trouble no oponente** (1): o herói escolhido fica com um efeito de uma rodada e as rolagens dele lembram do Trouble no cartão (sem herói escolhido, o cartão só avisa);
- **Edge em todas as ações** (2): efeito de uma rodada no vilão; as rolagens dele lembram do Edge;
- **Reação extra** e **Ação padrão extra** (2 cada): só o cartão do chat; o Narrador age;
- **Recuperação grátis** (2): teste de recuperação sem pagar Karma e a condição escolhida desliga;
- **Dado Marvel vira M** (3): a próxima rolagem do vilão já sai com o M (o cartão avisa); gasto durante um combate e não usado, o efeito sai quando o combate acaba;
- **Saúde ou Foco cheios** (4) e **tudo de volta** (6: Saúde e Foco cheios e todas as condições desligadas).

Cada gasto desconta os pontos (do vilão e, se faltar, dos colegas de equipe), aplica o efeito e manda um cartão com quem pagou e quanto sobra.

**Capangas**: um formulário com nome, Rank (1 a 3), o Rank do chefe (o capanga fica abaixo dele), os atributos (o botão **Padrão do livro** põe todos iguais ao Rank e Logic 0) e os traços, poderes e tags, um por linha. O resumo confere na hora as regras do livro (atributos somando 5 × Rank, um traço e um poder por Rank) e mostra a Saúde e o Foco pelo multiplicador da mesa. **Criar capanga** faz o NPC; os traços, poderes e tags que existem no mundo com o mesmo nome entram completos, e os outros entram só com o nome, para completar na ficha.

**Grande Luta**:

- **Grupos**: escolha um NPC e quantos são iguais a ele; o sistema cria um personagem "Nome (xN)" com a Saúde e o Foco de todos somados e o token ligado à ficha (todos os tokens do grupo são o mesmo personagem). A aba mostra quantos ainda estão de pé (a Saúde do grupo dividida pela de um integrante) e quanto sobrou ao ferido; quando um integrante cai, o Foco do grupo baixa para o que os que ficaram têm.
- **Iniciativa por lado**: marque os heróis e os adversários (os grupos e os NPCs com token na cena) e aperte **Começar**. Cada lado rola uma vez com o melhor modificador de iniciativa dele, o maior total começa (empate: os heróis) e não há rodada bônus. Depois, **Passar a vez**, **Trocar quem começa** e **Encerrar a luta**; cada passo vai para o chat.
- **Ataque dos heróis**: digite o dano de um alvo (o do cartão de dano, com o token do grupo marcado, já com a Redução de Dano dele) e quantos alvos o ataque pode atingir. Um ou dois alvos valem como um só; mais de dois atingem o grupo até o máximo do ataque, 10 ou os que estão de pé.
- **Vez do grupo**: escolha o atributo, o Foco que cada um paga e quantos atacam. O sistema cobra o Foco do grupo, reparte os ataques entre os heróis por igual (os que sobram vão para os de Rank mais alto; no mesmo Rank, sorteio) e rola **uma vez** com +1 para cada atacante a mais contra o herói mais visado. O cartão confere a Defesa de cada herói atacado, e o botão de dano vai para os heróis que a rolagem acertou (com um token marcado, vale o marcado).

### Rank X

Segue o Secret Wars (cap. 9). Rank X são os seres fortes demais para os números (Galactus, Uatu, a Fênix...). Eles são só do Narrador.

- **Criar**: nas **Ferramentas do Narrador**, aba **Rank X**, digite o nome, escolha uma **origem de Rank X** (Abstract Entity, Cosmic Being, Dominion ou Primordial Being, se o mundo tiver o conteúdo do Secret Wars) e aperte **Criar ficha de Rank X**. O sistema cria um NPC no modo Rank X, com a origem e as tags, os traços e os poderes narrativos que ela concede. Depois, arraste do compêndio os outros poderes narrativos, as limitações e os itens. A aba também lista as fichas de Rank X do mundo.
- **Transformar uma ficha**: no menu **⋮** da janela de qualquer personagem ou NPC, o Narrador tem **Transformar em Rank X** e **Voltar ao Rank normal**. Os números gravados da ficha não mudam.
- **A ficha**:
  - o Rank mostra **X**, e a Saúde e o Foco mostram **∞**;
  - o quadro **Rank X** traz o modo **Falível**, o modo **Infinito**, o **dano da rodada**, as listas de **poderes narrativos**, **limitações** e **itens**, e o **comportamento padrão**;
  - Rank X não tem Construtor.
- **Falível** (o padrão): atributos 20, defesas 30, multiplicador de dano x10, Iniciativa +20 e no máximo 100 de Foco por vez. As rolagens usam esses números.
- **Infinito**: as rolagens não acontecem. O chat avisa que o Narrador decide o resultado, e o Foco não tem limite.
- **Dano**: não tira Saúde nem Foco. O dano de Saúde soma no **dano da rodada**, que volta a zero quando a rodada do combate muda (ou pelo botão de zerar). Quem tem a limitação **Limited Omnipotence** pode cair inconsciente ao passar de **308** de dano numa rodada: o chat avisa uma vez, e a regra pede que ele esteja distraído ou ocupado.
- As fichas prontas de Rank X do Secret Wars chegam como NPCs no modo Rank X, com as limitações e os itens narrativos na ficha.

## Conteúdo (poderes, traços, origens...)

O sistema vem **sem conteúdo de livro**. Cada grupo monta o seu:

1. Cadastre itens à mão (aba **Itens** > Criar Item) ou
2. Importe um arquivo de conteúdo: na aba **Itens**, o Narrador vê o botão **Importar conteúdo**. Escolha um arquivo `.json` no formato abaixo. O sistema cria as pastas e os itens. Importar de novo não duplica nada: o item que já existe (mesmo tipo, nome e pasta) só **recebe os campos que estiverem vazios** (por exemplo, o atributo e a Defesa de um poder de ataque que o arquivo novo traz); o que você já preencheu ou mudou nunca é trocado. Se o arquivo trouxer uma imagem para o item, ela só substitui o ícone padrão do sistema, não uma imagem que você escolheu.

Formato do arquivo (`format` e `items` são obrigatórios; `system` usa os mesmos campos da ficha de cada item):

```json
{
  "format": "mmrpg-content",
  "version": 2,
  "items": [
    {
      "type": "power",
      "name": "Nome do poder",
      "folder": "Magic/Chaos",
      "system": { "powerSet": "Magic", "action": "Padrão", "duration": "Instantâneo", "cost": "10 de Foco", "description": "<p>...</p>" }
    }
  ]
}
```

Tipos aceitos: `power`, `trait`, `tag`, `origin`, `occupation`, `weapon`, `item` e `form`. O conjunto de um poder (`powerSet`) é gravado com o nome em inglês (`Basic`, `Elemental Control`, `Healing`, `Illusion`, `Luck`, `Magic`, `Martial Arts`, `Melee Weapons`, `Narrative`, `Omniversal Travel`, `Phasing`, `Plasticity`, `Power Control`, `Ranged Weapons`, `Resize`, `Shield Bearer`, `Sixth Sense`, `Spider-Powers`, `Super-Speed`, `Super-Strength`, `Tactics`, `Telekinesis`, `Telepathy`, `Teleportation`, `Translation`, `Weather Control`); a ficha mostra o nome em português.

Origens e ocupações listam o que concedem em `tags`, `traits` e (origens) `powers`, por nome (com `note` opcional, por exemplo `{ "name": "Connections", "note": "Criminal" }` cria "Connections (Criminal)"). Se existir um item de mesmo nome e tipo no mundo, a ficha copia os dados dele.

Uma forma (`form`) traz em `system`: `kind` (`suit`, `alternate` ou `transformation`), `rank` (`{ "mode": "none|set|add", "value": 4 }`), `changes` (lista de `{ "key": "system.health.max", "type": "add", "value": "20" }`) e as listas `powers`, `traits` e `tags` do que concede, no mesmo formato das origens.

Quem não for o Narrador não vê o botão. O arquivo é só uma lista de dados: nada nele é executado.

#### Fichas prontas (personagens)

O mesmo arquivo pode trazer **personagens** na lista `actors` (com ou sem `items`). O botão **Importar conteúdo** também aparece na aba **Personagens**. Os personagens vão para o compêndio **Fichas prontas** (aba **Compêndios**, pasta **MMRPG Content**), com as pastas que o arquivo indicar (por exemplo `Core/Heróis`) e as cores de `folderColors`. Para usar uma ficha, arraste-a do compêndio para a aba Personagens ou para a cena. Um personagem com o mesmo nome na mesma pasta não é criado de novo. Num Foundry sem compêndios do mundo, eles vão para a pasta **Fichas prontas** da aba Personagens.

**Imagens**: o arquivo pode trazer as imagens dentro dele (`assets`: nome → `data:image/webp;base64,...`, só `.webp`, `.png` ou `.jpg`). O importador envia cada uma para a pasta **mmrpg-fichas-prontas** dos arquivos do Foundry (a que já está lá não sobe de novo) e a usa no retrato e no token do personagem que a indica em `img`. Precisa da permissão de enviar arquivos (o Narrador tem). Uma imagem que não sobe deixa a ficha com a imagem padrão, com um aviso.

Cada personagem lista os itens que tem **pelo nome**. A ficha copia o item do mundo com o mesmo tipo e nome, com a descrição e as regras dele. Por isso, **importe antes o conteúdo** (poderes, traços, tags, origens, ocupações). Um nome com nota, como "Connections: Espionage", usa o item indicado em `from` ("Connections"). O que o mundo não tiver vira um item só com o nome, e o sistema avisa quantos foram. Para refazer com o conteúdo completo, apague o compêndio **Fichas prontas** e importe de novo.

```json
{
  "format": "mmrpg-content",
  "version": 3,
  "folderColors": { "Core": "#b3121f" },
  "actors": [
    {
      "type": "character",
      "name": "Nome do personagem",
      "folder": "Core/Heróis",
      "img": "core/nome-do-personagem.webp",
      "system": { "attributes": { "rank": { "value": 3 } }, "abilities": { "mle": { "value": 2 } }, "freeEdit": true },
      "items": [
        { "type": "power", "name": "Mighty 1" },
        { "type": "trait", "name": "Connections: Espionage", "from": "Connections" }
      ]
    }
  ],
  "assets": { "core/nome-do-personagem.webp": "data:image/webp;base64,..." }
}
```

Tipos de personagem aceitos: `character` e `npc`. As fichas importadas chegam com **Editar livremente** ligado.

> Não publique no GitHub arquivos com texto dos livros. O `.gitignore` deste projeto já ignora `*.privado.json` e a pasta `conteudo-privado/`.

### Imagens dos itens

Todo item sem imagem própria usa um **ícone padrão do sistema** (pasta `icons/default`), e cada coisa tem o seu: **588 ícones** feitos para os poderes, traços, tags, origens, ocupações, armas, equipamentos e formas pelo **nome** (por exemplo, *Flight* ganha asas, *Danger Sense* um alarme tocando e *Webslinging* uma teia de aranha), mais um por **conjunto de poderes**, um por **categoria** do compêndio (Regras, Ações, Condições, Façanhas, Manobras de Equipe, Itens Icônicos, Veículos, Sedes, Equipamento, Itens Narrativos, Naves Estelares) e um por tipo. Cada tipo tem a sua cor de moldura (poderes e formas em vermelho, traços em azul, tags em amarelo, origens em verde, ocupações em roxo, armas e equipamentos em cinza), então o tipo se reconhece de longe.

A ordem é: imagem do próprio item, depois o ícone do **nome**, depois o do conjunto (poder) ou da categoria, depois o do tipo. O nome é reconhecido em inglês e em português, sem acento, no singular ou no plural (*Danger Sense*, *Sentido de Perigo*); um nome que o sistema não conhece cai no ícone do conjunto ou do tipo. Itens novos já nascem com o ícone, o importador de conteúdo o aplica, a lista da ficha mostra a imagem ao lado do nome, e **renomear** ou **mudar o conjunto** de um item que ainda usa um ícone do sistema troca o ícone junto.

- Itens que você já tinha: as fichas já mostram os ícones novos na hora (nada foi gravado). Para gravá-los nos itens do mundo, na aba **Itens** o Narrador clica em **Aplicar ícones padrão**: só os itens **sem imagem** ou com um **ícone do sistema** mudam; uma imagem que você escolheu nunca é trocada.
- Imagem sua: clique na imagem na ficha do item (ou use o campo `img` no arquivo de conteúdo). Ela tem prioridade sobre o ícone padrão.
- Os ícones são de [game-icons.net](https://game-icons.net) (CC BY 3.0, artistas humanos, recoloridos e emoldurados); nenhum foi gerado por IA. O crédito de **cada arquivo** (ícone original e artista) está no `NOTICE`; mantenha esse arquivo ao redistribuir o sistema.

## Desenvolvimento

Precisa do Node 20 ou mais novo.

```
npm install      # só para o Handlebars, usado na validação
npm test         # testes automáticos (Foundry simulado)
npm run validate # confere system.json, templates, idiomas e CSS
npm run package  # gera dist/system.json e dist/mmrpg-<versão>.zip
npm run preview  # gera páginas HTML das fichas em previews/ para olhar no navegador
```

Os testes rodam sobre um Foundry **simulado** (`tests/support/foundry-stub.mjs`): conferem as regras, os modelos de dados, as fichas e o importador, mas não substituem abrir o sistema no Foundry de verdade. Os dados do d616 não são simulados.

O CSS fica em `css/mmrpg.css` (editado direto). Os textos ficam em `lang/pt-BR.json` e `lang/en.json`, que precisam ter as mesmas chaves (a validação confere).

### Publicar uma versão

1. Faça o commit na branch `main` e envie (push).
2. Crie a tag **com o `v`**, por exemplo `v1.0.1`, e envie a tag. O GitHub Actions roda os testes e a validação e publica `system.json` e `mmrpg-<versão>.zip` na página de Releases.

O fluxo copia a versão da tag para o `system.json` do pacote; não precisa editar o número à mão (mas mantenha `package.json` e `system.json` iguais).

## Licença

MIT, com o aviso de copyright de Rollbones Projects / Foundry Systems & Mods mantido. Fontes Roboto sob Apache 2.0 e SIL OFL 1.1. Detalhes em [NOTICE](NOTICE).
