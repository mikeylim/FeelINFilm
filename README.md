# FeelINFilm

FeelINFilm (FIF) helps you decide what to watch. Describe your mood, a film you liked, or the kind of movie you have in mind. You can also look up a title directly and explore its cast, ratings, trailers, and related films.

## Features

### Recommendation chat

- **Film-focused chat.** The first unrelated request in a conversation can receive a short courtesy answer and a reminder. Later unrelated requests receive only the reminder. The server handles simple whole-number calculations locally. Gemini assesses other requests in the same call that generates the reply. Off-topic exchanges stay visible in the chat and are omitted from later model context.
- **Conversational recommendations.** Gemini uses the current conversation to suggest films. Verified picks appear while matching continues, and ratings fill in afterward. A request with a rating minimum waits for the scores it needs to verify the picks.
- **Refine your picks.** Chat aims for five varied films by default and four for a quick shortlist. Ask for a specific number from one to ten. For a typical request, chat checks up to 13 candidates and can ask for one more batch if too few qualify. With the default models, Flash-Lite handles this extra batch within the same request deadline. Chat keeps your filters and reports how many films matched if the list still comes up short. **More picks** keeps the current criteria and skips titles already suggested.
- **Ask about specific films.** Select **Add to chat** on one or more recommendation cards and ask a question like “Which of these is shorter?” or “What else is like these?” The selected titles are attached to your message and stay visible in its chat history.
- **Suggested prompts.** Select a ready-to-send request like “Show me more films with a traditional Christmas setting.” The button sends the sentence exactly as shown.
- **Fresh picks within a chat.** Type a refinement, select a suggested prompt, or ask for “5 more movies please” or “5개 정도 추천해주세요”. Each new batch skips films already shown in that chat, even if you switch languages. You can still ask about earlier picks. Start a new chat to reset the suggested-film history.

### Movie lookup and ratings

- **Movie lookup.** Search by title or browse weekly trending films. Cards appear as soon as TMDB returns them, and ratings fill in afterward. Open a detail page for cast, crew, release information, awards summaries, and trailers where available.
- **IMDb Top 250.** Browse the ranked chart under Movie Lookup, see how many you’ve watched or saved to your Watchlist, and hide watched films when picking your next one. The app uses a public MDBList mirror with the existing MDBList key. [Ranked source list](https://mdblist.com/lists/snoak/imdb-top-250-movies)
- **Linked ratings.** Compare IMDb, Rotten Tomatoes, and Letterboxd scores in compact badges on movie cards and detail pages. Select a badge to open its source. A dash marks an unavailable score. Film details also show the TMDB community score when available.
- **Verified Oscar picks.** Direct winner questions with a ceremony year and category use the Academy records. Awards recommendations check each film’s IMDb ID against the requested ceremony and category. Cards show the exact wins and link to the ceremony.

### Watchlist, Watched, and imports

- **Watchlist.** Save films from lookup, recommendations, or detail pages and revisit them from the sidebar.
- **Watched films.** Mark titles as already watched from movie cards or detail pages and open **Watched** from the sidebar. Chat excludes watched films from recommendations by default, including when you ask for **More picks**. You can turn off the filter in the composer.
- **Search and sort your lists.** Filter Watchlist and Watched by title as you type. Use the direction button beside any sort in your lists, search results, or recommendations to flip the order. **Date watched** uses the viewing date. Films missing the selected score, date, or runtime appear last.
- **List dates.** Watchlist and Watched record their own action timestamps. Each list displays the dates in your timezone and sorts by its action date. Older entries keep their original order after dated entries. Select **Already watched** on a card or detail page to log a film. Add a viewing date, a personal rating, or both and select **Save**. Closing the dialog keeps the film in Watched and discards unsaved edits. Reopen it from the checkmark to edit your entry or remove the film.
- **Personal ratings.** Rate a film from 0.5 to 5 stars in the Watched dialog or directly on its detail page. Rating adds the film to Watched. Your scores appear on film cards, and Watched can sort by **My rating**.
- **CSV import.** Bring your WatchaPedia or Letterboxd lists into **Watched** and **Watchlist**. [Preview matches and resolve ambiguous titles](#import-a-csv-library) before saving.

### Accounts and profiles

- **Optional accounts.** Sign up with your name, email address, and password to sync saved and watched films, viewing dates, and ratings across devices.
- **Account chat history.** Conversations started while signed in save to your account, including prompts, replies, recommended films, and film attachments. Reopen them from **Recent chats** on another device or use **More chats** to see older conversations. Deleting a chat there removes its contents from your account.
- **Private profile.** Open your profile from your name in the top bar, add a photo, and choose up to ten favorite films. The profile also links to Watched and Watchlist and shows your list and rating counts.
- **My top 10.** Choose **Edit top 10** to search for films, add or remove picks, and move them up or down. Save the order to sync it across devices. Each ranked card shows linked IMDb, Rotten Tomatoes, and Letterboxd scores below the release year.

### Language and accessibility

- **Long film titles.** Hover over a truncated title or focus its link or button with the keyboard to read the rest. This works on movie cards, Top 10 picks, and films attached to drafts or sent chat messages. The film detail header also reveals long titles on hover. With reduced motion enabled, the text wraps instead of scrolling.
- **Browser-local preferences.** Switch between light and dark themes, reopen recent guest conversations, or dictate a prompt in a browser that supports speech recognition.
- **English, Korean, and French.** Use the language selector in the top bar to switch the interface, sample prompts, voice input, and new replies. FeelINFilm requests film metadata from TMDB in the selected language. Saved chats keep their original text.

## Quick start

Use Node.js 22.13+ within the 22.x release line, or Node.js 24.x.

```sh
git clone https://github.com/mikeylim/FeelINFilm.git
cd FeelINFilm
npm ci
cp .env.example .env
```

Add your provider keys to `.env` using the table below. Then start the development server.

```sh
npm run dev
```

Open the local URL printed by Vite, usually `http://127.0.0.1:5173`. Restart the server after editing `.env`.

## API configuration

| Variable | Used for |
| --- | --- |
| `TMDB_READ_ACCESS_TOKEN` | Recommended TMDB credential. Enables movie lookup, details, posters, and matching recommendations to film records. |
| `TMDB_API_KEY` | Alternative TMDB v3 credential. Use either TMDB variable. |
| `GEMINI_API_KEY` | Required for the recommendation chat. |
| `GEMINI_MODEL` | Optional primary model override. The default is `gemini-3.8-flash`. |
| `OMDB_API_KEY` | Optional. Provides IMDb scores and awards summaries where available. |
| `MDBLIST_API_KEY` | Enables the IMDb Top 250 tab and supplies Letterboxd, Tomatometer, and IMDb scores where available. |
| `PROVIDER_METRICS` | Optional. Set to `1` to log provider timings, chat outcomes, and server time to the first movie cards. |
| `VITE_SUPABASE_URL` | Supabase project URL. Used with the publishable key to enable accounts. |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Browser-safe Supabase publishable key. |

The server keeps provider credentials out of the browser bundle. Movie lookup requires TMDB. Chat requires both Gemini and TMDB. Chat starts with Gemini 3.8 Flash by default and can retry once with Gemini 3.5 Flash-Lite after a timeout, temporary failure, or rate limit on the primary model. After a successful fallback, that server instance can use Flash-Lite for one minute and retry on the primary model if Flash-Lite becomes unavailable. Initial generation and its fallback share a 40-second budget, and the full chat request has a 54-second deadline that includes film matching and ratings.

[TMDB credentials](https://developer.themoviedb.org/docs/getting-started) · [Gemini keys](https://aistudio.google.com/api-keys) · [OMDb keys](https://www.omdbapi.com/apikey.aspx) · [MDBList keys](https://docs.mdblist.com/docs/api)

## Set up accounts

1. Create or select a Supabase project. In the project's SQL Editor, run the pending migrations in order: [film library](supabase/migrations/20261204000000_create_user_films.sql), [profiles](supabase/migrations/20261204000100_create_user_profiles.sql), and [chat history](supabase/migrations/20261204000200_create_user_chats.sql). You can also apply them with `supabase db push` from a linked checkout. Supabase Auth manages accounts and passwords. Row-level security restricts library, profile, and chat data to the account that owns it.
2. Enable email and password signup and keep **Confirm email** enabled in Supabase Auth. Set **Site URL** to the deployed FeelINFilm origin. Allow the exact local URL, such as `http://127.0.0.1:5173/`, and each deployed URL you use for signup and password reset. [Auth redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)
3. Copy the project's URL and **publishable key** into `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env.local`. Add both to the Vercel build environment and redeploy for production. `VITE_` variables are public in the browser bundle. Use the publishable key for this app. [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys)
4. Configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) in Supabase before offering public signup. Test email confirmation, sign-in, and password reset on the deployed origin.

Guest lists and existing browser-local conversations stay in the browser. Account libraries, profiles, and recent chats load on sign-in and page reload. Existing users can add their name from **Edit profile**. Profile photos are resized in the browser and stored with the private profile.

## Import a CSV library

1. Sign in and open **Watched** or **Watchlist**. Choose **Import CSV**, select the destination list, and upload your UTF-8 CSV.
2. Select **Match films**. FeelINFilm looks up TMDB or IMDb identifiers when present, then matches by title and release year. It checks TMDB's other release dates when needed and can auto-select a clear title match with a one-year difference. Competing films and conflicting credits stay in **Needs review**. Confirmed results from **Find another match** are selected immediately in the preview.
3. Select **Import films** to save the matched movies. A Watched import keeps the file's half-star ratings and viewing dates where provided. Each list stores one entry per film. If the same film has multiple viewing dates in a file, the importer uses its latest dated entry. Existing list entries keep their account data.

WatchaPedia exports with `Title`, `Year`, `Rating`, and `WatchedAt` work directly. Letterboxd-style files can use `Title` or `Name`, `Year`, `tmdbID`, `imdbID`, `Rating` or `Rating10`, and `WatchedDate` or `Watched Date`. For rows with only a Letterboxd link, use **Find another match** to supply a title or a TMDB or IMDb link. A file can contain up to 5,000 rows and be up to 2 MB. [Letterboxd CSV format](https://letterboxd.com/about/importing-data/)

Public IMDb, Rotten Tomatoes, and Letterboxd scores load in batches on both film lists, including for earlier imports. Available scores are cached in the browser.

## Try a prompt

- “I liked Arrival. Suggest thoughtful science fiction under two hours.”
- “Recommend three Japanese films directed by Akira Kurosawa in the 1950s.”
- “Which films won Oscars at the 2020 ceremony?”

When you send a prompt, the server sends recent context from the conversation and any film attachments in that context to Gemini. With **Exclude watched films** enabled, the server also sends recent watched titles to Gemini and filters new recommendations against your active watched list. Signed-in users can reopen complete saved conversations. When you browse as a guest, the app keeps up to 15 recent chats in that browser and each site origin has its own local lists. Voice input fills the composer for review before sending. Speech recognition and microphone access depend on the browser.

## Verify changes

Run the automated tests and production build from the repository root.

```sh
node --test
npm run build
```

The tests cover recommendation counts and replacements, Oscar results, CSV matching, and IMDb chart validation. For changes to film cards, check a long and a short title in **Movie lookup**, chat, and **My top 10** at desktop and mobile widths.

## Build and serve

```sh
npm run build
npm start
```

The Node server serves the Vite build and API together. It listens on `127.0.0.1:4173` by default. Set `HOST` and `PORT` in the server environment to configure the listener.

The React interface lives in `src/`. The Node API, provider requests, recommendation matching, and rating integrations live in `server/`.

## Deploy to Vercel

1. Import the GitHub repository into Vercel with the repository root as the project directory. The included `vercel.json` selects Vite, runs `npm run build`, and serves `dist`.
2. Add your TMDB and Gemini credentials in the project's Environment Variables settings. Add OMDb and MDBList keys for their ratings and awards data. Apply the variables to Production and to Preview if you use preview deployments.
3. Deploy the commit that includes `api/` and `vercel.json`. After deployment, open `/api/home` on your deployed domain. You should see JSON with `providers.tmdb` and `providers.gemini` set to `true`. Then check movie lookup, a chat reply, and a direct link to a film or `/watchlist`.

If the homepage loads and `/api/home` returns Vercel's `404 NOT_FOUND`, check the deployment's source commit and root directory. The Vercel project needs the repository root with the API function files alongside the Vite project.

Vercel serves `api/` as Node functions, including the streaming search and chat endpoints. Provider timeouts, rate limits, and Gemini overload responses are always logged. Cache entries and rate counters live in each function instance. [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite) · [Vercel environment variables](https://vercel.com/docs/environment-variables)

### Chat metrics

Set `PROVIDER_METRICS=1` in the deployment environment to record successful requests alongside failures. From a linked checkout, summarize production logs with a current Vercel CLI. [Vercel CLI logs](https://vercel.com/docs/cli/logs)

```sh
vercel logs runtime --environment production --since 30m --query 'provider_request OR chat_request' --limit 10000 --json | node scripts/chat-metrics.js
```

The report shows the chat timeout rate for accepted requests, the Gemini timeout rate per provider attempt, and p50 and p95 server time to the first movie cards. Cancelled chats are counted separately. The script also accepts JSON lines from the local server.

## Credits

Film data and posters come from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB. The bundled TMDB mark is by Travis Bell under CC BY-SA 4.0. [TMDB](https://www.themoviedb.org) · [Mark attribution](https://commons.wikimedia.org/wiki/File:Tmdb.new.logo.svg) · [License](https://creativecommons.org/licenses/by-sa/4.0/)

OMDb and MDBList supply additional ratings and awards data when configured. The hero artwork was generated for this project. [OMDb](https://www.omdbapi.com/) · [MDBList](https://mdblist.com/) · [Font licenses](public/fonts/)

Oscar verification uses a bundled export of the Academy Awards Database covering film-linked wins through the 98th ceremony in 2026. The export includes IMDb identifiers to distinguish films with the same title. Refresh it with `python3 scripts/build-oscar-winners.py /path/to/oscars.csv` after reviewing a newer upstream export against the Academy’s results. [Academy Awards Database](https://awardsdatabase.oscars.org/) · [Pinned export](https://github.com/DLu/oscar_data/tree/c5e9716b7e020e70205d6b95f5a5678526c1b45f) · [BSD 2-Clause license](server/data/oscar-data-LICENSE.txt)
