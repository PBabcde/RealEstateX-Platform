---
name: Stale concept alternatives
description: Keep concepts generated from a replaced source safe and clearly separate from the current selected result.
---

When a source-photo race rejects a generated concept, let the user compare it with the source used for generation or save it as a separate project alternative. Saving an alternative must not change the selected result. Keep alternative image references protected from cleanup, and include their image bytes in project and portfolio backups.

**Why:** A generated image can remain useful even after its source photo changes, but attaching it as a normal result would make it appear to represent the new source.

**How to apply:** Preserve the current-result reference and selected scenario when saving stale output. Keep the alternative visibly marked as based on an earlier source, and update storage cleanup and transfer paths whenever alternative references are added.
