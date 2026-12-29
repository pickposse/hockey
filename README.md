# Hockey pool

A free weekly NHL pick'em. Everyone picks the same games, stars a few key picks and guesses a tiebreaker. The site runs on GitHub Pages, picks are stored in Firebase, and a GitHub job loads games and scores.

Until Firebase is connected, the site shows a preview with sample players.

## Set it up (once)

**1. Turn on the site.** In this repo: Settings > Pages > Deploy from a branch > `main`, folder `/ (root)` > Save.

**2. Create the Firebase project.** At console.firebase.google.com, create a project. Skip Analytics and stay on the free Spark plan. Then:
- Authentication > Get started > Email/Password > turn on the first switch only > Save.
- Firestore Database > Create database > choose a US location > Production mode.

**3. Connect the site.** Project settings (gear) > Your apps > Web (`</>`) > give it a name > Register. Copy the four values `apiKey`, `authDomain`, `projectId` and `appId` into `config.js`. These are meant to be public.

**4. Publish the database rules.** (Repeat this whenever `firestore.rules` changes.) Firestore Database > Rules. Delete what's there, paste everything from `firestore.rules`, and press Publish. Don't skip this: the rules keep picks hidden and locked.

**5. Give the score job its key.**
- Firebase: Project settings > Service accounts > Generate new private key. A file downloads.
- GitHub: this repo > Settings > Secrets and variables > Actions > New repository secret. Name it `FIREBASE_KEY` and paste the whole file as the value.
- Delete the downloaded file. **This key is private.** Never put it in the repo, a chat or an email.

**6. Create the pool.** Open the site right away and fill in "Set up the pool". The first person to do this becomes commissioner.

**7. Load the games.** This repo > Actions > Update scores > Run workflow. After it finishes, the first game list appears on the site.

**8. Invite people.** On the site: Account > Commissioner tools > Copy message.

## Test before inviting everyone

1. Join from a second phone or a private browser window using the invite link.
2. Make picks as that player. Your own Week tab should show the pick count at most, never which teams.
3. After a game starts, try to change that pick. It should be locked.
4. After it ends and the job runs, check the score and points.

## Each week

- New games appear Thursday for the following week. There's nothing you have to do.
- Before Monday's first game, use "Check who is missing", then "Email them a reminder".
- Rule changes made in Commissioner tools start with the next week that hasn't begun.

## If something looks wrong

- **Scores are behind.** GitHub's timer can run late. Actions > Update scores > Run workflow does it now.
- **The job failed.** Open the red run and read the last lines. The NHL feed is free but undocumented, so it can change without notice. You can enter scores by hand in Commissioner tools meanwhile.
- **Scores stopped after a long break.** GitHub turns off timers in public repos after about 60 quiet days. Actions > Update scores > Enable workflow.
- **"Can't load" or "not allowed".** Repeat step 4.
- **GitHub warns about a Google API key in `config.js`.** That one is expected. A warning about a private key is not: delete that key in Firebase and make a new one.

## Files

`app.js` screens, `live.js` Firebase, `preview.js` sample data, `logic.js` scoring and game selection, `firestore.rules` security, `bot/` score job. `node bot/test.mjs` checks the job and scoring without touching the real pool.
