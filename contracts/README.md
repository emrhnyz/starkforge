# StarkForge contracts

`GameRegistry` is a fixed, non-upgradeable PoC contract. It holds no funds and has no owner or admin functions.

| Function | What it does |
|---|---|
| `publish_game(game_id, content_hash)` | Records the caller as the game's creator. A `game_id` can be published once. Emits `GamePublished`. |
| `submit_score(game_id, score)` | Records the caller's score for a published game, updates their best score and the submission count. `score <= 9_999_999`. Emits `ScoreSubmitted`. |
| `is_published`, `get_game`, `best_score`, `score_count`, `game_count` | Views. |

## Deployments

| Network | Address | Class hash |
|---|---|---|
| Sepolia | [`0x078cd96b…ab5a9a`](https://sepolia.voyager.online/contract/0x078cd96bcd4f6ab7060224405c506fed454069811b5eeb92efcb8e14cfab5a9a) | `0x0076911b…6fb6` |

Full addresses and transaction hashes: [`deployments/sepolia.json`](deployments/sepolia.json).

## Mapping from the app

- `game_id`: the catalog UUID with dashes removed, as `0x…` (128 bits, fits in a felt252).
- `content_hash`: the catalog's SHA-256 `contentHash` (64 hex digits) as a `u256`.

## Known PoC limits

- Scores come from the player's client and are not verified. Do not attach rewards to them.
- Whoever publishes a `game_id` first owns it. After publishing, the server should check that the `creator` in the event matches the signed-in user, and issue a new id if it does not.

## Development

```bash
source ~/starkforge/env.sh   # on the dev server: scarb 2.22.0, snforge 0.65.0
cd contracts
scarb build
snforge test
```
