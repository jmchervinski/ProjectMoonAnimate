# Project Moon TTRPG – Automated Animations

Módulo do Foundry VTT que toca as animações do [Automated Animations](https://github.com/theripper93/autoanimations) quando você rola um ataque de arma na ficha do sistema **Project Moon TTRPG** (por exemplo, clicando no `1d12+3` da arma "Golpes Rápidos").

O sistema escolhe o alvo pela própria janela de alvo e resolve o ataque por clash, então o texto do chat não basta para o *Automated Animations For All* (AAFA) disparar. Este módulo se liga direto nos hooks do sistema e entrega o **item da arma de verdade**, o **token do atacante** e o **token do alvo** para o Automated Animations.

## Requisitos

- Sistema `projectmoonttrpg`
- [Automated Animations](https://github.com/theripper93/autoanimations) (`autoanimations`)
- [Sequencer](https://github.com/fantasycalendar/FoundryVTT-Sequencer) (`sequencer`)
- Um pacote de animações (JB2A gratuito ou Patreon)
- Opcional: [Automated Animations For All](https://gitlab.com/sir.sly/automated-animations-for-all). Não é necessário com este módulo; veja "Conflito com o AAFA" abaixo.

## Instalação

No Foundry: **Add-on Modules → Install Module**, cole a URL do manifesto:

```
https://raw.githubusercontent.com/jmchervinski/ProjectMoonAnimate/main/module.json
```

Ou copie esta pasta para `Data/modules/pmttrpg-automated-animations/` (o nome da pasta precisa ser igual ao `id`).

Depois ative o módulo no mundo.

## Como configurar uma animação

1. Abra **Configurações → Automated Animations → Automatic Recognition** (Global Automatic Recognition Menu).
2. Na aba **Melee** (ou **Range**), crie uma entrada com o **nome da arma**, por exemplo `Golpes Rápidos`.
   - O reconhecimento aceita parte do nome: uma entrada `Golpe` serve para "Golpes Rápidos" e "Golpe Pesado".
3. Escolha a animação (ex.: JB2A → Melee → Sword) e salve.
4. Na ficha, clique no dado da arma e escolha o alvo. A animação toca do seu token até o alvo, para todos os jogadores.

## Configurações do módulo

| Configuração | O que faz |
| --- | --- |
| Tocar animações de ataque | Liga/desliga o módulo. |
| Quando tocar | **Na rolagem do ataque** (padrão): assim que o atacante rola. **Quando o clash é resolvido**: depois que o defensor responde e os dados são comparados. **Só quando o ataque acerta**: só se o ataque conectar (passa `hitTargets` para o A-A). |
| Animar ataques sem alvo | Também anima quando a arma é rolada sem alvo. |
| Usar os alvos do Foundry como reserva | Sem alvo do sistema, usa os tokens marcados com a tecla **T**. |
| Log de depuração | Mostra no console (F12) cada ataque detectado. |

## Conflito com o AAFA

Se o *Automated Animations For All* estiver ativo com a opção **Check item** ligada, ele também pode reconhecer o nome da arma no card do chat, e a animação toca duas vezes. Nesse caso desligue o **Check item** do AAFA ou desative o AAFA: este módulo já faz o papel dele para o Project Moon.

## Macro

```js
const api = game.modules.get("pmttrpg-automated-animations").api;
const token = canvas.tokens.controlled[0];
const item = token.actor.items.getName("Golpes Rápidos");
api.play(token, item, Array.from(game.user.targets));
```

## Como funciona

| Hook do sistema | Quando dispara | Uso |
| --- | --- | --- |
| `updateChatMessage` (card de ataque com `clashState` pendente) | atacante declara o ataque com alvo | modo "Na rolagem" |
| `projectmoonttrpg.onAttackRoll` (com `clash`) | clash resolvido | modo "Clash" |
| `pmttrpg.attackConnected` | o ataque acertou | modo "Acerto" |
| `createChatMessage` (card `move-card` sem alvo) | arma rolada sem alvo | "Animar ataques sem alvo" |

## Se a animação não tocar

1. Ligue **Log de depuração** nas configurações do módulo. Se o Automated Animations não achar animação para o nome da arma, aparece um aviso na tela.
2. Abra o console (F12) e role o ataque: as linhas `pmttrpg-automated-animations |` mostram o que o módulo detectou (arma, atacante, alvo).
3. Confira se os tokens do atacante e do alvo estão na cena atual.

Cada ataque é processado em um único cliente; o Sequencer replica a animação para todos.
