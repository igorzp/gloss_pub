---
name: verify
description: Use before saying any Gloss change is done, fixed or passing, and before committing a finished task. Runs test, typecheck and build and reports the real output.
---

# Verify

Run all three, in this order, and read each output:

```sh
npm test
npm run typecheck
npm run build
```

Report each one as pass or fail, with the test count from vitest (projects `unit` and `worker`). If anything fails, show the failing lines and fix the cause. Don't weaken or skip a test to make it pass.

Never write "should pass" or "looks fine". Every claim needs the command output from this session.

For UI changes, also say how the owner can check them by hand: `npm run build && npx vite preview`, then open the printed URL. iPhone-specific behaviour (Home Screen install, speech) can only be confirmed on the device, so list it as an open check for the owner.
