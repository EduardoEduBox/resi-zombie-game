# Contribuindo para o Resi Zombie Game

Obrigado por dedicar seu tempo para contribuir! Cada relato de erro bem elaborado, melhoria na documentação e alteração no código torna este projeto melhor.

Repositório: [Resi Zombie Game](https://github.com/almeidiano/resi-zombie-game).

Branch principal: `main`.

## Configuração do ambiente

1. Faça um fork deste repositório e clone o seu fork.
2. Instale as dependências com `npm install`.
3. Utilize um modelo de fronteira (Opus 5.6 ou GPT-6.3 Astra) para auxiliar no desenvolvimento e implementar suas alterações.
4. Execute o jogo com `npm start` ou `npm run sandbox` (sem menu e sem ondas, com todas as armas e botões para chamar zumbis, congelá-los, voar pelo mapa e mudar o tempo).

## Testando suas alterações

Teste suas alterações antes de abrir um pull request.

- Certifique-se de que a skill `CHANGELOG` foi acionada para manter o histórico de versões de acordo com o padrão de versionamento semântico (Semantic Versioning), por exemplo, `1.5.6`.
- Execute as verificações pertinentes às alterações realizadas.
- Ao corrigir um bug, inclua um teste de regressão sempre que possível.
- Descreva como suas alterações foram verificadas.

## Relatando problemas

Ao reportar um erro, inclua os passos para reproduzi-lo, o comportamento esperado e o comportamento observado.

Discuta mudanças significativas antes de começar a trabalhar nelas.

## Pull Requests

- Mantenha cada pull request focado em uma única alteração de uma branch.
- Explique o problema, a abordagem utilizada e como as alterações foram testadas.
- Vincule issues relacionadas, quando houver.

## Convenções de código

Siga os padrões de nomenclatura, formatação e organização já utilizados no projeto. Evite alterações que não estejam relacionadas ao objetivo do seu pull request.

### Conventional Commits

Todas as mensagens de commit devem seguir a especificação [Conventional Commits](https://www.conventionalcommits.org/pt-br/v1.0.0/).

O formato padrão é:

`<tipo>(<escopo>): <descrição>`

Utilize os seguintes tipos de acordo com a natureza da alteração:

| Tipo | Quando utilizar |
|---|---|
| `feat` | Adição de uma nova funcionalidade. |
| `fix` | Correção de um bug. |
| `docs` | Alterações na documentação. |
| `refactor` | Refatoração sem alterar o comportamento. |
| `style` | Alterações de formatação que não afetam a lógica. |
| `test` | Adição ou modificação de testes. |
| `chore` | Tarefas de manutenção e configuração. |
| `perf` | Melhorias de desempenho. |

**Exemplos:**

```text
feat(weapons): add sniper weapon
fix(zombies): correct enemy collision detection
docs: update installation instructions
refactor(player): simplify movement logic
style(hud): adjust health bar formatting
test(combat): add weapon damage tests
chore(deps): update project dependencies
perf(rendering): optimize zombie animations
```

Mantenha as descrições curtas, objetivas e escritas no imperativo. Utilize o escopo para indicar a parte do projeto afetada, quando pertinente.

Para alterações incompatíveis com versões anteriores (*breaking changes*), utilize `!` após o tipo ou escopo e descreva a quebra de compatibilidade no corpo do commit ou em um rodapé `BREAKING CHANGE:`.

## Além do código

Escrever código é apenas uma das formas de ajudar. Você também pode melhorar a documentação, reproduzir um problema, sugerir uma redação mais clara ou ajudar alguém a começar.
