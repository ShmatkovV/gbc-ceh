# ГБЦ ЦЕХ 1.19 — cloud hosting and partner read-only cabinet

The owner continues using the existing web app and signed Android APK. The partner visits `/viewer.html`, a separate named Firebase app with session-only Google persistence, a memory-only Firestore cache, and no data-writing API. Finance uses the same `core.js` as the owner app. No account IDs, emails, credentials or real records are included in public assets or this repository.

## Access
Deploy only the owner-specific copy of `cloud/firestore.rules.template`, preserving the existing owner email substitution. In the Firebase console, an administrator creates `viewerAccess/partner` with exactly two string fields: `email` (the partner's verified Google identity) and `workspaceUid` (the owner UID). The ACL is readable only by the designated partner and owner. No client can create, edit, list or delete it. The five business collections permit the partner to read that exact workspace only; every existing creation and update condition remains owner-only, and metadata remains owner-only. ACL changes and authorization errors terminate the viewing session. For revocation, remove or change the administrator-managed ACL. Do not grant the partner a Firebase console/IAM role.

## Build and deploy
`GBC_WEB_CONFIG=/private/firebase-web-config.json python3 cloud/build.py`
The public app output contains no ACL/private ID or customer data. Test:
`node cloud/viewer.test.cjs && node cloud/cloud.test.cjs && node test/core.test.cjs && node test/ui.test.cjs && node test/native-finance.test.cjs`.
Publish hosting with the owner's local Firebase CLI:
`cd cloud && firebase deploy --config firebase.hosting.json --only hosting --project gbc-e60c0`.
Use the already verified owner-specific Rules template via Firebase Console separately; never deploy the old root rules. The production database must not contain disposable test orders. Only the partner can confirm sign-in under their own Google account.

## Fund transfers (1.19)
New cash-only operation kinds fundIn/fundOut are included in cash flow, period reports and partner read-only viewing. They are excluded from profit, partner ledgers, deposits and loan balances. Update all clients before entering these new kinds: older clients would classify them as shared expenses. The independent Fund application does not receive automatic mirrored entries. No Firestore rule changes are needed.
