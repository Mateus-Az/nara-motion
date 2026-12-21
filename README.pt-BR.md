# Nara Motion

[English](README.md)

Nara Motion é um sistema de movimentação de personagem em terceira pessoa por motion matching para navegador, construído sobre three.js e sem etapa de build. O projeto roda diretamente como módulos ES, combina tomadas capturadas de locomoção, agachamento, ações e armas a 60 Hz, e inclui um visualizador no navegador com 44 rotas de teste programadas além de controle interativo por teclado e mouse.

![Visualizador do Nara Motion](docs/viewer.jpg)

## Início rápido

Requer Node.js 22 ou mais recente.

```sh
git clone <url-do-repositorio>
cd nara-motion
npm install
npm start
```

Abra `http://127.0.0.1:8737` em um navegador desktop. Use a barra lateral para reproduzir qualquer uma das 44 rotas de teste ou clique no botão de controle para conduzir a personagem diretamente.

## Controles

No modo de controle interativo:

| Entrada | Ação |
| --- | --- |
| `W` `A` `S` `D` (ou setas) | Mover |
| `Shift` | Correr |
| `Alt` | Alternar entre andar e trotar |
| `C` | Alternar agachamento |
| `Espaço` | Saltar, ou transpor o obstáculo quando estiver próximo dele |
| `Q` / `E` | Esquivar à esquerda / à direita |
| `S` + `Q` ou `E` | Esquivar para trás |
| `V` | Deslizar durante a corrida |
| `H` | Derrubar a personagem |
| `1` | Sacar ou guardar fuzil |
| `2` | Sacar ou guardar pistola |
| Botão direito do mouse | Mirar (saca o fuzil se estiver desarmada) |
| Botão direito + esquerdo | Atirar |
| `R` | Recarregar |
| Arrastar mouse / roda | Girar câmera / aproximar |
| `Esc` | Sair do modo de controle |

## O que há dentro

- **Motion matching**: Busca em bancos de poses a 60 Hz usando posições e velocidades dos pés, velocidade da pelve e trajetória futura, escolhendo quadros compatíveis com a direção e a velocidade pedidas.
- **Transições inercializadas**: Quando o matcher troca de tomada ou entra e sai de uma ação, diferenças de pose e velocidades angulares decaem continuamente até zero, em vez de misturar dois clipes por cross-fade.
- **Travamento de pés**: Sinais de contato em cada quadro prendem os pés apoiados ao chão e resolvem o comprimento das pernas para que o pé permaneça no lugar durante o apoio e se solte ao sair do chão.
- **Limites articulares**: Braços, punhos, ombros e cabeça ficam restritos a amplitudes anatômicas, com desaceleração próxima ao limite de cada faixa.
- **Manuseio de armas**: Saque, guarda, mira, disparo, recarga, recuo diante de paredes e posicionamento das duas mãos para fuzil e pistola, aplicados sobre a locomoção e o agachamento.
- **44 rotas de teste**: Sequências programadas que cobrem marchas, direções, curvas, agachamento, saltos, esquivas, deslize, transposição de obstáculo, quedas e armas, usadas tanto no visualizador quanto na suíte automatizada de testes.

## Como usar na sua própria cena three.js

A função `loadBuilt()` em `src/body/character.js` carrega os bancos binários de `data/` com `fetch`, monta o esqueleto, o manequim base, o traje, o matcher, as ações e o controlador de armas, e retorna um objeto cujo campo `actor` é um `THREE.Group`.

```js
import * as THREE from 'three'
import { loadBuilt } from './src/body/character.js'

const scene = new THREE.Scene()
const character = await loadBuilt()
scene.add(character.actor)

// false exibe o manequim base; true exibe o traje
character.wear(false)

// Chame uma vez por quadro com o tempo em segundos e a velocidade alvo no mundo (vx, vz) em m/s.
// Passe um quarto argumento (ângulo de orientação em radianos) para deslocar olhando em uma direção.
function animate(dt) {
  character.matcher.step(dt, 0, 2.4)
}
```

Controles opcionais disponíveis em `character.matcher`:

- `character.matcher.low = true` para agachar.
- `character.matcher.actions.fire('jump')` (também `'slide'`, `'evade'`, `'vault'`, `'knockdown'`).
- `character.matcher.arms.fire('rifle')` (também `'pistol'`, `'aim'`, `'fire'`, `'lower'`, `'reload'`, `'stow'`).
- `character.matcher.ragdoll.hit({point, impulse})` para derrubá-la com um golpe seu, em metros e N s no mundo. Ela cai, fica imóvel e se levanta sozinha.
- `character.matcher.reset()` para retornar à origem e ao estado inicial.

Como `loadBuilt()` resolve `data/*.bin` e `data/*.json` em relação a `src/body/character.js` via `fetch`, sirva os arquivos do repositório por HTTP (ou passe os bancos `Float32Array` já carregados diretamente para `createBuilt(data, ranges)` em Node.js).

## Estrutura do projeto

```text
index.html          Página de entrada do visualizador no navegador
server.mjs          Servidor HTTP estático local (padrão 127.0.0.1:8737)
src/
  app/              Loop do visualizador, entrada de teclado/mouse, câmera, palco e 44 rotas
  body/             Esqueleto, manequim, ossos procedurais e carregador da personagem
  motion/           Motion matcher, formato de pose, inercialização, travamento de pés, limites e ações
  ragdoll/          Queda com peso, repouso e volta à posição de pé
  suit/             Geometria procedural do traje, capacete e mochila
  weapons/          Geometria de fuzil e pistola, máquina de estados das armas e resolução das mãos
data/               Bancos binários de poses a 60 Hz (.bin) e metadados (.json)
test/               Suítes de teste executadas com node --test
tools/              Extração offline de tomadas, conversão Kimodo, amplitude articular e regressão
docs/               Documentação de arquitetura e do fluxo de dados
```

## Limites

- Experimental; APIs e formatos internos podem mudar.
- Uma personagem por instância do matcher.
- Apenas plano horizontal (sem rampas, escadas ou terreno irregular).
- O controle interativo exige um navegador desktop com GPU.

## Documentação

- [Guia de incorporação](docs/EMBEDDING.md) e [exemplo mínimo jogável](examples/minimal/)
- [Arquitetura](docs/ARCHITECTURE.md)
- [Dados de movimento e extração](docs/DATA.md)
- [Como contribuir](CONTRIBUTING.md)

## Licença

O código-fonte é licenciado sob a Apache License 2.0; veja [LICENSE](LICENSE) e [NOTICE](NOTICE).

Os dados de movimento em `data/` não são cobertos pela licença Apache 2.0. Cada conjunto mantém seus próprios termos, descritos em [data/README.md](data/README.md) e [NOTICE](NOTICE).
