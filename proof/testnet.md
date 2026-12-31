# Live run on Stellar testnet

Written by `npm run prove` on 2026-12-31T16:19:10.004Z. 21 of 21 went as they should.

Contract: [CC5UZKS522F2YHWZMI5BTIJ4L2CFUMJ4PSENNZHUVUTZLKIVPYYHATWY](https://stellar.expert/explorer/testnet/contract/CC5UZKS522F2YHWZMI5BTIJ4L2CFUMJ4PSENNZHUVUTZLKIVPYYHATWY)

| What | Result | Receipt |
|---|---|---|
| split: sponsor locks 50 test XLM | Job 2 | [receipt](https://stellar.expert/explorer/testnet/tx/78af2e9ea51cdc081099d49b4957d0f18123df81399396a826b22d582f91bb72) |
| attack: sponsor takes the money back early | Refused: It is too early for this step. The waiting time has not passed yet. | refused before it was sent |
| attack: code that fetches its answers later | Refused: Refused before testing: this code can do more than calculate. It could read storage or the clock, or call another contract, so a test today would prove nothing about tomorrow. | refused before it was sent |
| settle: sponsor locks 50 test XLM | Job 4 | [receipt](https://stellar.expert/explorer/testnet/tx/0d4e434e58174d685f1e3023c58adb57eb068226a02aa07ab78b93ec8191fb2c) |
| silent sponsor: drawing the tests before the wait is over | Refused: It is too early for this step. The waiting time has not passed yet. | refused before it was sent |
| split: cheat code | Failed test 1, rule 1. Nothing paid | [receipt](https://stellar.expert/explorer/testnet/tx/5b42eeff5b84367878caf87e2967e026656ef7354ba2060fc4eaff98579b0223) |
| loan: sponsor locks 50 test XLM | Job 6 | [receipt](https://stellar.expert/explorer/testnet/tx/47db7c1caec56873cd4ab8f53d2a1ddf13d5c3fb25cd39b67040199bf8ca6da3) |
| settle: cheat code | Failed test 1, rule 4. Nothing paid | [receipt](https://stellar.expert/explorer/testnet/tx/ce04c2c19c47968f1f65ac9f0191b1efc6e907918a25b3bda68da2e5a781a472) |
| split: buggy code | Failed test 1, rule 3. Nothing paid | [receipt](https://stellar.expert/explorer/testnet/tx/05f7dbfb0b325ed4935d6190be197a570a110c2cd76c4b6e3d2216b4ce573ebf) |
| attack: sponsor swaps the secret after seeing the code | Refused: This secret does not fit the seal, so the hidden tests stay closed. | refused before it was sent |
| loan: cheat code | Failed test 1, rule 3. Nothing paid | [receipt](https://stellar.expert/explorer/testnet/tx/1ae0e99f0d9da364cea00b58cceada2280c9df495fb8a8c3f4757a59054da052) |
| settle: buggy code | Failed test 2, rule 3. Nothing paid | [receipt](https://stellar.expert/explorer/testnet/tx/8db4df434a8459d547edf95bee828f4a07b75d1d401ca140e3cd98c468178861) |
| split: honest code | 20 of 20 passed, builder paid | [receipt](https://stellar.expert/explorer/testnet/tx/f559739d97b9cee11f0868a08078d68a1032a34c6e7141d278ecde325bb71405) |
| split: anyone replays the hidden tests for free | 20 of 20 pass again | refused before it was sent |
| loan: buggy code | Failed test 1, rule 3. Nothing paid | [receipt](https://stellar.expert/explorer/testnet/tx/5e4667f98c968525ddd7e575aeef1b4d712c0ccceb16dec6dbc83d45e810647b) |
| settle: honest code | 20 of 20 passed, builder paid | [receipt](https://stellar.expert/explorer/testnet/tx/debe89f76eced85627cacda03f8d120cd79b5a7ac6941f21e6748a3af78ae94c) |
| settle: anyone replays the hidden tests for free | 20 of 20 pass again | refused before it was sent |
| loan: honest code | 20 of 20 passed, builder paid | [receipt](https://stellar.expert/explorer/testnet/tx/e20786c7c7163e8b97d3894b74d5e991cefd2f5d6bb3f777e79f936b0cceea95) |
| loan: anyone replays the hidden tests for free | 20 of 20 pass again | refused before it was sent |
| silent sponsor: the network draws the tests | Tests drawn after 60 seconds | [receipt](https://stellar.expert/explorer/testnet/tx/e6fd098a09368608bc665ac6cfc32cba067a4d7321db6891568cc759f457de3d) |
| silent sponsor: builder is still paid | Job 3 | [receipt](https://stellar.expert/explorer/testnet/tx/9cfa4f06d76e571d882775433a647754f1062200b55f857190cd458b595f9fe7) |
