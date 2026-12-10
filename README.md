# Academy Bookshelf

A digital bookshelf for the academy's smartboards. It shows your PDF books page by page, with play
buttons for audio and video placed right on the page, and classroom tools for teaching on a big screen.

It runs on the academy's Synology NAS, inside the school network. Teachers open it in the smartboard's
web browser. Nothing is put on the internet.

**What you can do with it**

- See all books on a bookshelf, grouped by course, with a search box.
- Open a book as one page or two pages side by side, turn pages with the big arrows, swipe, or the keyboard.
- Tap the round play buttons on a page to play listening tracks (with slow, normal, fast and repeat) or videos.
- Write on the page with a pen, mark it with a highlighter, rub lines out, undo, and clear the page.
  Drawings are remembered on that smartboard for each page.
- Zoom in and drag the page around, or go full screen.
- Spotlight: darken the page except for a circle you move around.
- Cover: slide a screen down over the page and pull it up line by line.
- Show answers: typed answers appear in red on the page (teachers only), and you can tap each one to hide it again.
- Move the toolbar to the bottom, left or right of the screen, so it is easy to reach.
- A teacher password, and an optional student password that never shows answers.

---

## Contents

1. [Put it on the Synology NAS](#1-put-it-on-the-synology-nas)
2. [Open it on a smartboard](#2-open-it-on-a-smartboard)
3. [Add a book](#3-add-a-book)
4. [Add play buttons and answers](#4-add-play-buttons-and-answers)
5. [Get a new version](#5-get-a-new-version)
6. [Good to know](#6-good-to-know)
7. [If something does not work](#7-if-something-does-not-work)
8. [For developers](#8-for-developers)

---

## 1. Put it on the Synology NAS

You do this once. It takes about 20 minutes. You need a NAS account that is in the **administrators** group.

The app runs in **Container Manager**, Synology's tool for running small apps like this one.
Container Manager only works on some Synology models. Check yours in step 1.

### Step 1: Install Container Manager

1. Log in to the NAS in your web browser (DSM).
2. Open **Package Center**, search for **Container Manager**, and click **Install**.
   If you cannot find it, your NAS model cannot run it. Please stop here and ask for help.

### Step 2: Make the folders

1. Make a new shared folder called **bookshelf**: open **Control Panel > Shared Folder > Create**,
   name it `bookshelf`, and keep the other settings as they are.
2. Open **File Station**. Inside **bookshelf**, make a folder called **library**. Your books go here (see [Add a book](#3-add-a-book)).
3. Installing Container Manager made a shared folder called **docker**. Inside it, make a folder called
   **academy-bookshelf**. The app's settings go here.

You should now have:

```
bookshelf/
  library/            <- books go here
docker/
  academy-bookshelf/  <- the settings file goes here
```

### Step 3: Create the project

1. Open **Container Manager** and click **Project**, then **Create**.
2. **Project name:** `academy-bookshelf`
3. **Path:** choose the `docker/academy-bookshelf` folder from step 2.
4. **Source:** choose **Create docker-compose.yml**, and paste in everything from the file
   [`docker-compose.yml`](docker-compose.yml) in this repository.
5. Change the lines marked `CHANGE ME`:
   - `TEACHER_PASSWORD`: the password teachers will type. Choose something not easy to guess.
   - `STUDENT_PASSWORD`: leave it as `""` for now. If you fill it in, people who log in with it see the
     books but never the answers or the Pin tool.
   - `SESSION_SECRET`: type any long jumble of letters and numbers. You never need to remember it.
   - The `volumes` line: if your **library** folder is not at `/volume1/bookshelf/library`, change that part.
     You can see the real path in File Station: right-click the folder, choose **Properties**, and look at **Location**.
6. Click **Next**. If you are asked about **Web Station**, leave it off. Click **Next**, then **Done**.

Container Manager now downloads the app and starts it. When the project shows a green **Running** status, it is ready.

### Step 4: Find the address

The bookshelf is at `http://<NAS address>:8080`.

To find the NAS address, open **Control Panel > Network > Network Interface** and look at the **IP address**
(for example `192.168.0.20`). The bookshelf is then at `http://192.168.0.20:8080`.

Ask whoever looks after the academy's network to give the NAS a **fixed IP address** (also called a
DHCP reservation), so this address never changes.

---

## 2. Open it on a smartboard

1. Open the smartboard's web browser (Chrome works best) and go to the address from step 4, such as `http://192.168.0.20:8080`.
2. Type the teacher password. You stay logged in on that smartboard for 30 days.
3. Save it as a bookmark, or **Add to home screen**, so it is one tap away.
4. In a book, tap **Full** in the toolbar for full screen.

**The toolbar**

| Button | What it does |
| --- | --- |
| Move | Normal mode. Tap play buttons, swipe to turn pages, drag a zoomed page around. |
| Pen / Highlight | Write or highlight. Pick a colour and a line size next to it. |
| Eraser | Touch a line to remove it. |
| Undo / Clear | Take back the last change, or clear all drawings on the pages you see. |
| Spotlight | Darken everything except a circle. Drag the circle. Use Smaller and Bigger to change its size. |
| Cover | Pull the orange handle down or up to hide or show part of the page. |
| Answers | Show or hide the answers on this book (teachers only, and only if the book has answers). |
| Smaller / Fit / Bigger | Zoom. Fit goes back to the whole page. |
| Pages | Switch between one page and two pages. |
| Full | Full screen on and off. |
| Toolbar | Move the toolbar to the bottom, left or right. |
| Pin | For setting up books: tap the page to get the position for a new play button (teachers only). |

Keyboard (if the smartboard has one): left and right arrows turn pages, `+` and `-` zoom, `0` fits, `f` is full screen,
`Esc` closes the spotlight or cover.

---

## 3. Add a book

Each book is **one folder** inside `bookshelf/library`. The simplest book is a folder with just a PDF in it:

```
library/
  Bridging Course 1/
    student-book.pdf
```

Refresh the bookshelf page and the book appears. Its name comes from the folder name.

A book with sound, video and settings looks like this:

```
library/
  bridging-1-student/
    book.pdf          <- the pages
    cover.jpg         <- optional: a cover picture (otherwise page 1 is used)
    book.json         <- optional: name, shelf, play buttons and answers
    audio/
      1-01.mp3
      1-02.mp3
    video/
      unit1-song.mp4
```

Use **MP3** for audio and **MP4** for video. Those play on every smartboard browser.

To copy files to the NAS, use File Station's **Upload** button, or open the folder from a computer on the
academy network.

### The book.json file

`book.json` is a small text file with the book's settings. You can make it in any plain text editor
(Notepad on Windows, TextEdit on Mac set to plain text, or [VS Code](https://code.visualstudio.com/)).
The [sample book's book.json](sample-library/sample-book/book.json) is a good one to copy and change.

```json
{
  "title": "Bridging Course 1",
  "subtitle": "Student Book",
  "shelf": "Bridging Course",
  "level": "Level 1",
  "pdf": "book.pdf",
  "hotspots": [],
  "answers": []
}
```

| Setting | What it means |
| --- | --- |
| `title` | The book's name on the shelf. |
| `subtitle` | A smaller line under the name, such as "Workbook". |
| `shelf` | Books with the same shelf name sit together on the bookshelf. |
| `level` | A small label under the book, such as "Level 2". |
| `pdf` | The PDF's file name, if the folder has more than one PDF. |
| `cover` | The cover picture's file name, if it is not called `cover.jpg`. |
| `order` | A number to sort books on a shelf (1 comes first). |
| `spread` | `false` to open the book one page at a time. |
| `pageOffset` | If the printed page numbers are different from the PDF page numbers. For example, if printed page 1 is the 3rd page of the PDF, use `2`. Then teachers can type the printed page number to jump to it. |
| `hotspots` | The play buttons (next section). |
| `answers` | The answers (next section). |

A few rules for `.json` files, because one small mistake stops the file from working:
text goes in "double quotes", items in a list are separated by commas, and there is **no comma after the last item**.
If the file has a mistake, the book shows a red **Check book.json** label on the shelf. You can paste the file into
[jsonlint.com](https://jsonlint.com/) to find the mistake.

---

## 4. Add play buttons and answers

### Play buttons (hotspots)

1. Put the sound file in the book's `audio` folder, for example `audio/1-01.mp3`.
2. Open the book on the bookshelf and go to the page.
3. Tap **Pin** in the toolbar, then tap the page where the button should go.
4. A line like this appears. Tap **Copy**.

   ```json
   { "page": 12, "x": 48.5, "y": 20.1, "type": "audio", "file": "audio/track.mp3", "label": "1" }
   ```
5. Paste it into the `hotspots` list in `book.json`, and change `file` and `label`:

   ```json
   "hotspots": [
     { "page": 12, "x": 48.5, "y": 20.1, "type": "audio", "file": "audio/1-01.mp3", "label": "1.01" },
     { "page": 14, "x": 30, "y": 62, "type": "video", "file": "video/unit1-song.mp4", "title": "Unit 1 song" }
   ]
   ```
6. Save the file and refresh the book.

| Setting | What it means |
| --- | --- |
| `page` | Which page of the PDF (the Pin tool fills this in). |
| `x`, `y` | Where on the page, in percent from the left and from the top (the Pin tool fills this in). |
| `type` | `audio`, `video` or `link` (a web page). |
| `file` | The file inside the book folder, such as `audio/1-01.mp3`. |
| `url` | For `link` buttons only: the web address to open. |
| `label` | Short text on the button, such as a track number. Leave it out for an icon only. |
| `title` | The name shown in the audio player. |

### Answers

Answers are short texts that appear in red on the page when a teacher taps **Answers**.
Use the **Pin** tool to find the spot where an answer starts, then add it to the `answers` list:

```json
"answers": [
  { "page": 3, "x": 48, "y": 41.6, "text": "at eight o'clock" },
  { "page": 3, "x": 50.5, "y": 47.1, "text": "pancakes", "size": 3 }
]
```

`size` is the text size (2.2 if you leave it out; bigger numbers make bigger text). `width` (in percent of the page)
makes long answers wrap onto more lines.

Answers are only sent to people who logged in with the teacher password.

---

## 5. Get a new version

When the app is improved here on GitHub, a new version is built automatically. To use it on the NAS:

1. Open **Container Manager > Project**, select **academy-bookshelf**, and click **Stop**.
2. Open **Image**, select `ghcr.io/moseseng002-lgtm/academy-bookshelf`, and click **Delete**.
3. Go back to **Project**, select **academy-bookshelf**, and choose **Action > Build**.
   It downloads the newest version and starts it again.

Your books, passwords and settings are kept. Drawings on smartboards are kept too.

---

## 6. Good to know

- **Keep books off GitHub.** This repository is public. Publishers' books and audio belong only on the NAS,
  never in this repository. Only the made-up sample book is stored here.
- **Inside the academy only.** The bookshelf works on the academy's network. Do not open port 8080 on the
  router to the internet. If you later want teachers to use it from home, ask about Synology's VPN Server
  package first.
- **Drawings are saved on each smartboard**, in that browser. They are not shared between rooms, and clearing
  the browser's data removes them.
- **Backups.** Your books are normal files on the NAS, so include the `bookshelf` folder in your usual NAS backup
  (for example Hyper Backup).
- **Big PDFs.** Large scanned PDFs (hundreds of MB) open more slowly on older smartboards. Saving the PDF with
  "reduce file size" or 150 to 200 dpi images makes pages turn faster.
- **Using publishers' materials.** Check that your licence for a book allows showing a digital copy in class.

---

## 7. If something does not work

| Problem | Try this |
| --- | --- |
| The page does not open at all | Check the project says **Running** in Container Manager. Check the address and the `:8080` at the end. Make sure the smartboard is on the academy network, not a guest Wi-Fi. |
| "Port already in use" when building the project | Something else on the NAS uses 8080. In docker-compose.yml change `"8080:3000"` to `"8090:3000"` and use `:8090` in the address. |
| Container Manager cannot download the image ("denied" or "not found") | The image may not be public yet. On GitHub, open your profile, **Packages**, **academy-bookshelf**, **Package settings**, and set **Change visibility** to **Public**. |
| The bookshelf is empty | The `volumes` line in docker-compose.yml must point at your **library** folder. Each book must be a folder with a PDF inside it. |
| A book shows **Check book.json** | The book.json file has a typing mistake. See [The book.json file](#the-bookjson-file). |
| A play button does nothing | Check the `file` name in book.json matches the real file exactly, including capital letters and `.mp3`. |
| Everyone has to log in again every day | Set `SESSION_SECRET` in docker-compose.yml, then rebuild the project. |
| Too many wrong passwords | After 10 wrong tries the login waits 10 minutes. |

To see what the app is doing: **Container Manager > Container > academy-bookshelf > Log**.

---

## 8. For developers

The app is deliberately small, with no build step:

| Path | What it is |
| --- | --- |
| `server.js` | The web server (Node.js + Express): login, book list, sending files. |
| `public/` | The website: `index.html` (shelf), `reader.html` (reader), `login.html`, `css/`, `js/`. |
| `public/js/reader.js` | The reader and all smartboard tools. Uses [PDF.js](https://mozilla.github.io/pdf.js/) to draw pages. |
| `sample-library/` | The sample book. `tools/` has the script that made its PDF. |
| `test/` | Server tests (`npm test`). |
| `Dockerfile`, `docker-compose.yml` | The container recipe and the NAS settings. |
| `.github/workflows/docker.yml` | Tests the code and publishes the container image to GitHub Packages. |

Run it on your own computer (needs [Node.js](https://nodejs.org/) 20 or newer):

```bash
npm install
TEACHER_PASSWORD=teacher npm start
# open http://localhost:3000 and log in with "teacher"
```

It reads books from `sample-library/` unless you set `LIBRARY_DIR` to another folder.

Settings (environment variables): `TEACHER_PASSWORD`, `STUDENT_PASSWORD`, `SESSION_SECRET`, `SITE_NAME`,
`LIBRARY_DIR`, `PORT` (default 3000), `SESSION_DAYS` (default 30), `TRUST_PROXY` (only if you put it behind a reverse proxy).

**Ideas for later:** an editor to place play buttons by dragging instead of editing book.json, teacher accounts,
saving drawings on the NAS so they follow the teacher between rooms, and a page thumbnail strip.
