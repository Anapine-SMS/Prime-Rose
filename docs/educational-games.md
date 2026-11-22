# Educational games

Teachers manage subject/topic question assignments from Educational Games. Assignments target classes, individual students, or both, and have start/end times. Only students assigned the game can play through the portal or accept school invitations. Sharing requires an assignment end date.

Students use Game settings → Play with a friend for live Chess or Scrabble. Only eligible school friends appear in the lobby. Outside friends use the copied assignment invitation, which expires with the assignment. Live matches require internet; solo games remain playable after loading offline. Guest solo rounds can be restarted during the invitation period.

Hints and recovery tools require timed teacher questions. Costs double per reward and cap at 100 questions; smaller banks repeat their questions. A wrong answer or timeout ends the round. Live Chess undo proofs are consumed on the server. Moves are validated on the server and protected against concurrent updates. Scrabble responses include only the requesting player's rack.

Solo scores persist in device storage and upload on reconnect while the app is open. Signed assignment permits allow scores earned within the assignment period to upload for seven days after the permit's play window. Removing an assignment or its recipient revokes uploads. Closed-app background uploading and offline live multiplayer are not supported.

Deployment must apply both November 22 arcade migrations before serving the new code. The portal Vercel build command already runs the migration deployment script. No production database migration is run by the local build.

Validation:

- `node --test --test-isolation=none tests/arcade.test.cjs` (17 tests)
- `npm run typecheck`
- `npm run lint -w @prime-rose/portal`
- `npm run build:portal`

Browser review used installed Chrome at 375 × 667 and desktop size, with simulated API responses. It covered all 10 layouts, offline questions, incorrect answers, offline score upload on reconnect, and Chess synchronization between isolated sessions. Database-facing permission, expiry, privacy and stale-move behavior are covered separately by service tests with mocked persistence.
