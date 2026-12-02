# Pendências e pontos "pendente de validação"

Esta lista diz o que o sistema **assume** onde o livro deixa dúvida e o que **ainda não foi conferido**. Nada aqui foi inventado: onde o texto do livro não responde com clareza, a ficha usa a leitura mais provável e marca o ponto abaixo. Quando o seu grupo decidir de outro jeito, o Narrador muda a configuração (quando existe) ou edita o item.

## Não testado no Foundry de verdade

Os testes automáticos rodam num Foundry **simulado**. A demonstração interativa roda o mesmo código (modelos de dados, regras, ficha e modelos Handlebars) num navegador, também sobre o Foundry simulado. Falta confirmar, abrindo o sistema no Foundry v13 e no v14:

- carregar o sistema, criar personagem, abrir todas as abas, arrastar itens;
- ícones das condições no token (`CONFIG.statusEffects`) e o seletor de status do Foundry;
- dano de fim de turno no combate (`combatTurnChange`), que só roda para o Narrador;
- **Assistente de construção** (botão no cabeçalho): a janela (`ApplicationV2` com `HandlebarsApplicationMixin`; foi simulada nos testes, não aberta no Foundry), os cinco passos, o filtro da lista de poderes, a rolagem interna da janela, o botão **Confirmar** criando os itens (origem e ocupação com o que concedem) e a anotação no Histórico; a trava da ficha (Rank e atributos só leitura, sem criar, apagar nem soltar poder, traço, tag, origem e ocupação) e o botão **Editar livremente**;
- janela **Rolar com opções** (Shift + clique, `DialogV2.prompt`) e o bloco de NA e Acerto/Erro no cartão (a lista de alvos vem da tecla T no momento da rolagem; o número da Defesa só aparece para o Narrador e o dono do alvo);
- janela de diálogo de quantidade (usa o diálogo do Foundry; `prompt` do navegador só como reserva);
- formas: troca do nome do token na cena (tokens já colocados e o token-modelo), diálogo "Nova forma" (`DialogV2.prompt`) e a tabela da aba **Valores** da ficha da forma;
- cor do texto herdada da janela do Foundry: a ficha foi vista com texto escuro nas caixas claras (janelas antigas do Foundry); se o seu tema deixar o texto claro, avise;
- exportar e importar o arquivo do personagem pelo navegador;
- **Ícones dos itens**: o botão **Aplicar ícones padrão** da aba Itens (posição no cabeçalho, no v13 e no v14), os ícones SVG como imagem de item (lista da ficha, ficha do item, barra lateral e cartão de chat) e a imagem ao lado do nome nas listas da ficha;
- importar o conteúdo pelo botão **Importar conteúdo** (é o caminho oficial; pacotes LevelDB não foram gerados).

## Regras com leitura assumida

| Ponto | O que a ficha faz | Como mudar |
|---|---|---|
| Bônus temático sem nenhum conjunto de poderes | Calcula Rank − número de conjuntos; sem conjunto, não dá bônus | Edite o poder/ficha à mão |
| Redução de Dano contra dano contínuo (Em Chamas, Sangrando) | Cada nível de RD de Saúde protege 5 do **total** do fim de turno | Configurações do Jogo: desligue "Dano de Em Chamas e Sangrando no fim do turno" e aplique à mão |
| Recuperação soma o atributo | Recupera dado Marvel × Rank **mais** Resiliência/Vigilância | Configurações do Jogo: "Recuperação com Karma soma o atributo" |
| Edge e Trouble que se anulam no mesmo teste | O Livro manda o Narrador decidir; o sistema **não** anula sozinho (cada re-roll acontece na ordem em que o botão é clicado) | O Narrador não usa um dos dois |
| Karma que dá Trouble ao atacante: quem gasta | O Narrador escolhe o personagem no botão do cartão (tokens marcados; sem marcação, personagens dos jogadores). Só o Narrador clica | — |
| Edge de Karma e Trouble de Karma: qual dado | Edge: quem rola escolhe (sugere o pior). Trouble: sempre o melhor dado (no empate, o dado Marvel) | Use os botões de Edge/Trouble de cada dado, sem Karma |
| Bad Karma (Spider-Verse): consequências | A ficha conta o Bad Karma e o Karma emprestado; o Fantástico de falha e a falha de tecnologia ficam com o Narrador. O botão **Cobrou −1** tira 1 ponto | — |
| A Primeira Família (Secret Wars) | Configuração do Jogo ligada à mão; quem não tem Karma gasta 1 do colega que tem mais; desliga ao acabar o combate | Configurações do Jogo: "A Primeira Família (Karma da equipe)" |
| Importar de novo um arquivo de conteúdo | Item que já existe (tipo, nome e pasta iguais) só recebe os campos **vazios**; nada preenchido é trocado, e a imagem do arquivo só troca o ícone padrão. Um campo que você esvaziou de propósito volta a ser preenchido | Não importe de novo, ou ajuste o item depois |
| Acerto contra a Defesa (cartão de ataque) | Compara o total com a Defesa do **mesmo atributo** do ataque (Corpo a Corpo contra a Defesa de Corpo a Corpo), ou, num **poder** com o campo **Contra a defesa de** preenchido, com a Defesa desse outro atributo (as armas seguem sempre o mesmo atributo); igualar acerta; o Fantástico Supremo (6, M, 6) acerta sempre. É só um aviso no cartão: não muda dano nem Saúde | Ignore o aviso e decida à mesa |
| NA no cartão (Shift + clique) | Igualar a NA passa; o Fantástico Supremo passa sempre; o Fantástico comum não passa sozinho | Ignore o aviso e decida à mesa |
| Assistente: o que impede de confirmar | Estourar os pontos, as escolhas de poder ou as de traço trava o **Confirmar**; um erro de pré-requisito **novo** (que a ficha não tinha antes) também. Sobrar pontos ou escolhas deixa confirmar (só avisa). Erros que a ficha já tinha antes não travam | Use **Editar livremente** |
| Assistente: Rank sugerido | Sugere o próximo Rank só quando a construção do Rank atual está completa (pontos, poderes e traços todos usados); senão sugere completar o atual. O Rank nunca desce e vai até 6 | Escolha outro Rank no primeiro passo |
| Assistente: atributo acima do teto | Um atributo que já passava de 3 + Rank (ficha antiga) não é cortado, mas também não sobe | Use **Editar livremente** |
| Trava da construção | Só personagens **novos** nascem travados; fichas antigas e importadas ficam livres; NPC nunca trava. A trava é da ficha: macros e módulos que atualizam os dados direto passam | Botão **Editar livremente** na ficha |
| Mighty (multiplicador) | Tratado como poder comum; o multiplicador do poder vem do texto | Edite o multiplicador do item (`+N` ou `xN`) |
| Sentidos Aguçados (Heightened Senses) numerados em Atlantes e Lobisomens | Importados como no texto da origem | Confira a origem |
| Mudanças de Rank de Vampiro, Lobisomem, Simbionte e Venom | Ficam no texto da origem; **não** sobem o Rank sozinhas | Use uma **Forma** com Rank "pelo menos"/"soma" |
| Ficha de Rank X | Fora do cálculo automático | Modo manual |
| Origens Cria (Brood), Marginais (Marginalians) e Artificiais | Importadas só com o texto | Confira |
| Poderes narrativos | Marcados como "decisão do Narrador"; não entram no cálculo | — |
| Perfis do capítulo 8 e apêndices | Conferidos por amostra, não um por um | Confira o que for usar |
| Armaduras e listas de equipamento | Não estão no conteúdo importado (só armas) | Cadastre à mão ou com uma Forma |

## Limitações conhecidas

- Poderes importados do arquivo público de exemplo não trazem atributo de ataque nem multiplicador de dano. Para rolar o ataque de um poder, edite o poder (campos **Atributo do ataque**, **Contra a defesa de** e **Multiplicador**) ou role o atributo direto. O arquivo privado completo já vem com os poderes de ataque configurados.
- O assistente de construção só **adiciona**: para tirar ou trocar um poder, traço ou tag, ligue **Editar livremente**.
- O cálculo automático vale para personagens. NPCs ficam manuais (ligue **Calcular Saúde, Foco e Karma** se quiser).
- A ficha usa a janela antiga do Foundry (ApplicationV1), aceita na v13 e v14 e prevista para sair na v15.
- O arquivo de conteúdo completo (poderes, traços, origens... do livro) é **privado**: não vai no pacote do sistema nem no GitHub.
