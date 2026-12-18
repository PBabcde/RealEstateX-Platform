---
name: Coolify Literal variable refresh
description: A confirmed Coolify environment-variable refresh quirk encountered while restoring the RealEstateX coach.
---

When the RealEstateX coach still receives a provider 401 after an environment variable appears correct, inspect key precedence first. In Coolify, toggling the variable's Literal/interpolation setting off and back on, then saving, restored coach operation in this incident.

**Why:** The user confirmed the coach worked again after toggling Literal off and on; this was non-obvious behavior in the production configuration UI.

**How to apply:** If a valid-looking Coolify variable does not take effect, first confirm the app is selecting the intended variable, then try toggling Literal off and back on and saving. Never request or expose the secret value.
