# Wild Guess Live questions

The shared question collection for the Wild Guess Live trivia game. GitHub Actions runs `collect.mjs` twice an hour, and the app reads the files directly.

- `index.json` lists what there is.
- `q/<category>/<number>.json` holds up to 200 questions each. New ones go in the last file.
- `daily/<number>.json` is the daily challenge, counted from 30 December 2026. Never change a day once it exists.

`collect.mjs` is built from the game's own code, so change it there.

## Where the questions come from

Each question names its `source`. `index.json` lists every source with its site and licence. The licences differ: some require credit and sharing alike (Open Trivia Database, Wikipedia, TVmaze, Wiktionary), and The Trivia API allows non-commercial use only. Many questions are reworded or built from a source's facts. Pictures and song clips are links to the original sites, not copies.
