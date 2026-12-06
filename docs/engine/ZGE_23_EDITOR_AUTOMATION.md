# Reproduce the editor workflow

Run `npm run dev` from the repository root and open [World Library](http://127.0.0.1:8790/#worlds). Local authoring requires the PHP development launcher and its loopback session. Data persists in the repository's world directory.

1. Select **Create world**, enter the name, stable ID and description, and open its new draft in Studio.
2. Use **Landscape** to edit geographic controls and placements. **Apply design** loads the project in the actual game viewport. Use the hierarchy and transform gizmos for individual placements.
3. Select **Save** and wait for the revision acknowledgement. **Play** opens the working copy with private gameplay storage. **Publish saved draft** releases the acknowledged revision and captures its Studio preview.
4. Return to the library and select **Explore / Play**. Use **World survey** for travel, viewpoints and rehearsals. **Revisions** opens older releases or restores one as a new draft. **Duplicate** starts a separate world identity and history.

## Browser authoring

The scripts require PHP, the installed Node dependencies and Playwright Chromium. The authoring harness edits through actual Studio controls. Its PHP fixtures provide temporary session state. The authoring target is the durable repository world directory unless an explicit test directory is supplied.

```sh
node scripts/zge23-author.mjs verdant-reclamation
node scripts/zge23-author.mjs shattered-frontier
node scripts/zge23-author.mjs ashfall-meridian
node scripts/zge23-author.mjs ancient-convergence
node scripts/zge23-author.mjs eclipse-basin
```

The first run must produce Verdant's successful restart record before another world can be authored. Each design consists of explicit terrain, river, route, architecture and grove strokes. The brush expands to individually named placements before the editor receives the design. The full project remains editable independently of these recipes. Existing published IDs are reopened on replay. The same command can resume a draft after an interrupted authoring run.

```sh
node --test tests/world-library.test.mjs
node scripts/zge23-revisions.mjs
node scripts/zge23-playtest.mjs
node scripts/zge23-survey.mjs
node scripts/zge23-review.mjs
```

The revision exercise uses the five milestone worlds and publishes the acknowledged civic-site and starter-economy edits when needed. Use a disposable copy of the world directory for destructive experiments. The registry regression test configures its own temporary world directory. Run the final survey on its own for comparable frame timing. Each world has a browser/renderer warm-up, the same viewport, and a complete evidence folder.
