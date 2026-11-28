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

