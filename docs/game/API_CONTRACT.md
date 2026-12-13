# TaekLink Game — API & WebSocket Contract

## REST Endpoints (`/api/v1/game/...`)
- `GET /profile`, `POST /profile/bootstrap`, `POST /profile/visual`
- `GET /catalog`, `GET /catalog/version`
- `GET /daily`, `POST /missions/{group}/start`, `POST /missions/attempts/{id}/batch`, `POST /missions/attempts/{id}/finish`, `POST /missions/{group}/replace`, `POST /missions/{group}/quiz/submit`
- `GET /commander/radar`, `GET /commander/assessments`, `POST /commander/assessments` (Coach/Admin)
- `GET /team`, `POST /companions/{id}/recruit`, `POST /companions/{id}/upgrade`, `POST /formation/save`
- `GET /cards`, `POST /cards/{id}/upgrade`, `POST /decks/{id}/save`
- `GET /equipment`, `POST /equipment/{id}/equip`, `POST /equipment/{id}/upgrade`, `POST /equipment/{id}/breakthrough`
- `GET /shop`, `POST /shop/quote`, `POST /shop/purchase`, `POST /stamina/potion`
- `GET /campaign`, `GET /boss-event`, `GET /tower`, `GET /weekly`, `GET /achievements`, `GET /leaderboard`, `GET /inbox`, `POST /inbox/{id}/claim`
- `POST /battles/start`, `GET /battles/{id}/snapshot`, `POST /battles/{id}/command`, `POST /battles/{id}/ticket`
- `GET /parent/policy`, `PUT /parent/policy`, `GET /parent/report`, `POST /lease/heartbeat`
- `GET /admin/audit`, `POST /admin/catalog/publish`, `PUT /admin/flags`

## WebSocket (`/game/battle?ticket=<opaque-60s-single-use>`)
- **Client Commands**: `HELLO`, `RESUME`, `SELECT_CARD`, `UNSELECT_CARD`, `REROLL_ALL`, `END_TURN`, `PAUSE`, `ABANDON`, `PING`
- **Server Events**: `STATE_SNAPSHOT`, `TURN_STARTED`, `PLAN_UPDATED`, `HAND_REROLLED`, `ROUND_LOCKED`, `ROUND_RESOLUTION_STARTED`, `ACTION_RESOLVED`, `DAMAGE`, `HEAL`, `SHIELD`, `STATUS_CHANGED`, `UNIT_KO`, `INTENT_CHANGED`, `ROUND_RESOLUTION_FINISHED`, `BATTLE_PAUSED`, `BATTLE_RESUMED`, `BATTLE_EXPIRED`, `BATTLE_FINISHED`, `REWARD_PENDING`, `REWARD_GRANTED`, `POLICY_CHANGED`, `CONNECTION_REPLACED`, `ACK`, `REJECT`, `PONG`
