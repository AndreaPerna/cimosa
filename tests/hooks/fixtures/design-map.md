# Copy of the map of the design map feature, so that the tests do not read docs/plans.

## Map

- **C1 plan-workflow skill** (changed; S6): tells Claude when and how to write the map.
- **C2 design.md** (changed; S6): can hold a `## Map` section.
- **C3 plan.md** (same): goal, decisions, risks and steps.
- **C4 Design reviewer** (changed; S6): compares the map with the text and the steps.
- **C5 preview.js** (changed; S2, S3): reads both files and makes the page.
- **C6 map.js** (new; S2, S3): reads the map, checks it and computes the positions.
- **C7 dagre** (new; S1): places boxes and links.
- **C8 Plan tab** (changed; S4): draws the steps as a seam.
- **C9 Design tab** (new; S5): draws the components, today and after.
- **C10 Side panel** (changed; S4, S5): details and corrections of the picked item.
- C1 -> C2: writes
- C1 -> C3: writes
- C2 -> C4: is reviewed by
- C3 -> C4: is reviewed by
- C2 -> C5: map section
- C3 -> C5: plan
- C5 -> C6: section and step codes
- C6 -> C7: boxes and links
- C5 -> C8: steps
- C5 -> C9: placed map
- C8 -> C10: picked step
- C9 -> C10: picked component
