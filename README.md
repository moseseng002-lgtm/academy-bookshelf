# Academy Bookshelf

A digital bookshelf for the academy's smartboards. It shows your PDF books page by page, with play
buttons for audio and video placed right on the page, and classroom tools for teaching on a big screen.

It runs on the academy's Synology NAS, inside the school network. Teachers open it in the smartboard's
web browser. Nothing is put on the internet, unless you choose to run it on [an online server](#option-d-an-online-server) with https.

**What you can do with it**

- See all books on a bookshelf, grouped by course, with a search box (press `/` to jump to it), shelf filters, and covers or a list.
- Pin the books for today's class to **Today's lesson** at the top of the page, and open them with the number keys `1` to `9`.
- Tap the (i) on a book for its details: continue where you stopped, or start from the beginning.
- The Spotlight at the top shows one book at a time, big: the books you opened last, Today's lesson, and books marked `featured`. Move between them with the arrows or dots. It only moves by itself while Play is on (Pause keeps it still), and the arrow button shrinks it to a thin bar.
- Tap Flip in the corner of a cover (or press `F`) to turn the book over and read its back cover: the description, level and series, with Open book and Flip back.
- Display (the sun button at the top): Light, Dark or High contrast, and bigger books for the back of the room. Kept on each smartboard.
- Season (also under Display): a gentle Spring, Summer, Autumn, Winter or Holiday colour, or Auto by date, with an optional soft snow (or petals, or leaves) far behind the books. Kept on each smartboard.
- Library insights (Menu > Library insights): books by shelf and level, the books opened most this week on that smartboard, and how many are pinned, with a button to reset the usage history (books, pins, drawings and notes are kept).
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
- A student link (and QR code) that lets students play the books' audio and videos with no password, but never see the books or answers.
- An Android app for the smartboards (Nexo and others) that opens the bookshelf full screen from its own icon, and a Windows app for a PC, so no browser setup is needed. Both stay up to date by themselves.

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

You do this once. There are four ways to run the bookshelf. Pick the first one that works for you:

| Way | What you need | Good to know |
| --- | --- | --- |
| **A. Container Manager on the NAS** (below) | A NAS **administrator** account, and a NAS model that offers Container Manager | The easiest to keep running and update. |
| **B. Node.js on the NAS** ([steps](#option-b-nodejs-on-the-nas)) | A NAS **administrator** account. Works on most models, including ones without Container Manager | A few more steps, but it still runs by itself on the NAS. |
| **C. A Windows PC at the academy** ([steps](#option-c-a-windows-pc-at-the-academy)) | A Windows PC that stays on during classes. **No NAS administrator needed** | The Windows app: double-click **Academy Bookshelf.exe**, nothing to install. The books still live on the NAS. The PC just shows them to the smartboards. |
| **D. An online server** ([steps](#option-d-an-online-server)) | A free Oracle Cloud account | Works from **every building and from home**, with a secure https address and the same logins. Free. The books live on the server. |

**Can't find Container Manager?** There are two usual reasons:

- **Your NAS account is not an administrator.** Only administrators can open **Package Center** and
  **Control Panel**. If you only see your personal settings, ask the person who set up the NAS to use way A or B
  with you, or to make your account an administrator. Otherwise, use way C, which needs no administrator.
- **Your NAS model does not offer Container Manager.** Older and budget models (many "j" models, for example) don't.
  An administrator can see the model under **Control Panel > Info Center**. It is also printed on a sticker on the NAS.
  Use way B or C.

### Option A: Container Manager

It takes about 20 minutes and needs a NAS account in the **administrators** group.

#### Step 1: Install Container Manager

1. Log in to the NAS in your web browser (DSM).
2. Open **Package Center**, search for **Container Manager**, and click **Install**.
   If you can't find it, see **Can't find Container Manager?** above.

#### Step 2: Make the folders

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

#### Step 3: Create the project

1. Open **Container Manager** and click **Project**, then **Create**.
2. **Project name:** `academy-bookshelf`
3. **Path:** choose the `docker/academy-bookshelf` folder from step 2.
4. **Source:** choose **Create docker-compose.yml**, and paste in everything from the file
   [`docker-compose.yml`](docker-compose.yml) in this repository.
5. Change the lines marked `CHANGE ME`:
   - `TEACHER_PASSWORD`: the password teachers will type. Choose something not easy to guess.
   - `STUDENT_PASSWORD`: leave it as `""` for now. If you fill it in, people who log in with it see the
     books but never the answers, and cannot change buttons.
   - `SESSION_SECRET`: type any long jumble of letters and numbers. You never need to remember it.
   - The `volumes` line: if your **library** folder is not at `/volume1/bookshelf/library`, change that part.
     You can see the real path in File Station: right-click the folder, choose **Properties**, and look at **Location**.
6. Click **Next**. If you are asked about **Web Station**, leave it off. Click **Next**, then **Done**.

Container Manager now downloads the app and starts it. When the project shows a green **Running** status, it is ready.

#### Step 4: Find the address

The bookshelf is at `http://<NAS address>:8080`.

To find the NAS address, open **Control Panel > Network > Network Interface** and look at the **IP address**
(for example `192.168.0.20`). The bookshelf is then at `http://192.168.0.20:8080`.

Ask whoever looks after the academy's network to give the NAS a **fixed IP address** (also called a
DHCP reservation), so this address never changes.

#### Step 5: Let it update itself every night

This makes the NAS fetch the newest version of the bookshelf each night, so you never have to.

1. Open **Control Panel > Task Scheduler > Create > Scheduled Task > User-defined script**.
2. **General** tab: Task name `Update Academy Bookshelf`, User **root**, and tick **Enabled**.
3. **Schedule** tab: **Run on the following days**: Daily. **Time**: 03:00 (any time when nobody teaches).
4. **Task Settings** tab: in **Run command**, paste:

   ```sh
   cd /volume1/docker/academy-bookshelf && docker-compose pull && docker-compose up -d && docker image prune -f
   ```

   (If your **docker** folder is on another volume, change `volume1`.)
5. Click **OK**. To try it now, select the task and click **Run**. The bookshelf is gone for about a
   minute while it restarts, and nothing else changes: books, passwords and teachers are kept.

#### Step 6: Put the app on the smartboards

See [The Android app](#the-android-app-for-smartboards) below.

### Option B: Node.js on the NAS

This needs a NAS **administrator** account. It runs the same app without Container Manager.

1. **Install Node.js.** Open **Package Center**, search for **Node.js**, and install the newest version
   (for example **Node.js v20**).
2. **Make the folders.** Open **Control Panel > Shared Folder > Create** and make a shared folder called `bookshelf`.
   In **File Station**, make two folders inside it: `library` (for books) and `app` (for the app).
3. **Get the app.** On your computer, download
   [academy-bookshelf.zip](https://github.com/moseseng002-lgtm/academy-bookshelf/releases/latest/download/academy-bookshelf.zip)
   and unzip it. Open the unzipped `academy-bookshelf` folder, and upload **everything inside it** into `bookshelf/app`
   with File Station.
4. **Fill in the settings.** On your computer, open `settings.example.json` in Notepad (or TextEdit), change the passwords,
   and change `LIBRARY_DIR` to `"/volume1/bookshelf/library"`. Save it as `settings.json`, and upload it into `bookshelf/app`.
   (See step 5 of Option C for what each setting means.)
5. **Make it start by itself.** Open **Control Panel > Task Scheduler > Create > Triggered Task > User-defined script**.
   - **General** tab: Task name `Academy Bookshelf`, User **root**, Event **Boot-up**, and tick **Enabled**.
   - **Task Settings** tab: in **Run command**, type `sh /volume1/bookshelf/app/start-bookshelf.sh`
   - Click **OK**. Select the new task and click **Run** to start it now.
6. Open `http://<NAS address>:8080` (see [Step 4: Find the address](#step-4-find-the-address)).

If it doesn't open, look at `bookshelf/app/bookshelf.log` in File Station. It says what went wrong.

Each time it starts (for example when the NAS restarts), it checks for a new version of the bookshelf and updates
itself first. Your `settings.json` is kept. To get a new version straight away, select the task and click **Run**
after stopping the running one (or restart the NAS).

### Option C: A Windows PC at the academy

This needs **no NAS administrator**. A Windows PC runs the app, and the app reads the books from a folder on the NAS.
The PC must be switched on during classes, and the smartboards must be on the same network as the PC.

1. **Make the book folder on the NAS.** In **File Station**, open a shared folder you are allowed to add files to,
   and make a folder called `library` inside it. Your books go here (see [Add a book](#3-add-a-book)).
2. **Open the NAS from the PC.** On the PC, open File Explorer, click the address bar, type `\\` followed by the
   NAS's name or address (for example `\\192.168.0.20`), and press Enter. Log in with your NAS account and tick
   **Remember my credentials**. Open your `library` folder and copy its address from the address bar, for example
   `\\192.168.0.20\teachers\library`.
3. **Get the app.** Download
   [academy-bookshelf.zip](https://github.com/moseseng002-lgtm/academy-bookshelf/releases/latest/download/academy-bookshelf.zip),
   right-click it, choose **Extract All**, and extract it to `C:\`. You now have a folder `C:\academy-bookshelf`.
   Nothing else needs installing: the Windows app has everything it needs inside.
4. **Start it and fill in the settings.** Double-click **Academy Bookshelf** (`Academy Bookshelf.exe`) in that folder.
   - If Windows says **Windows protected your PC**, click **More info**, then **Run anyway**. Windows says this
     about apps that aren't from a big company. It only asks the first time.
   - The first time, it opens your settings in Notepad. Change:
     - `TEACHER_PASSWORD`: the password teachers will type.
     - `STUDENT_PASSWORD`: leave it as `""`, or fill it in for a second password that never shows answers.
     - `SESSION_SECRET`: any long jumble of letters and numbers.
     - `LIBRARY_DIR`: the folder address from step 2, written with **forward slashes**. For example,
       `\\192.168.0.20\teachers\library` becomes `"//192.168.0.20/teachers/library"`.

   Save and close Notepad. The bookshelf starts and opens in your web browser. A black window stays open and
   shows the bookshelf's address. Leave it open (you can minimise it). Closing it stops the bookshelf.
5. **Allow it through the firewall.** Windows asks whether to allow Academy Bookshelf on networks. Tick **Private networks** and click **Allow**.
   Then open **Settings > Network & internet**, click the academy's network, and check it is set to **Private**. If it says
   **Public**, the smartboards cannot reach the PC (see [If something does not work](#7-if-something-does-not-work)).
6. **Find the PC's address.** The black window shows it, for example `http://192.168.0.35:8080`. Open that on a smartboard,
   or put [the Android app](#the-android-app-for-smartboards) on the smartboards.
   (You can also press the Windows key, type `cmd`, press Enter, type `ipconfig` and look for **IPv4 Address**.)
   On the PC itself, `http://localhost:8080` also works, and its Student link still shows the address phones need.
7. **Make it start every morning.** Press **Windows key + R**, type `shell:startup`, and press Enter. A folder opens. Right-click
   **Academy Bookshelf**, choose **Show more options > Create shortcut**, and move the shortcut into that folder.
   Then, in **Settings > System > Power**, set the PC never to sleep while plugged in.

**Updates are automatic.** Each time the app starts, it checks for a new version. If there is one, it asks
"Update now?" and says yes by itself after 15 seconds, downloads it, and starts again. Your settings, teachers and
books are kept. To skip updates, add `"AUTO_UPDATE": false` to `settings.json`, and to stop it opening the browser,
add `"OPEN_BROWSER": false`.

(Older copies started with **start-bookshelf.bat**, which needs Node.js installed. It still works, but the app is easier.)

Ask whoever looks after the network to give this PC a **fixed IP address**, so the smartboard bookmark keeps working.

### Option D: An online server

The same bookshelf, with all its books and tools, runs on a server on the internet. Every building, and teachers
at home, open it at one https address (for example `https://books.myacademy.com`). Teachers log in as they do now:
the teacher password, then their name and PIN. Students need no password: a teacher gives them the
[student link](#step-7-give-students-the-audio-and-videos), which plays the audio and videos only.

This guide uses **Oracle Cloud's Always Free** server. It costs nothing: you get a server with 2 processors and
12 GB memory, up to 200 GB of space and 10 TB of downloads a month, for as long as you like
(see [Oracle's Always Free list](https://docs.oracle.com/en-us/iaas/Content/FreeTier/resourceref.htm)).
It takes about an hour.

> **Two rules that keep it free**
>
> 1. **Stay on the free account.** Never click **Upgrade** or **Upgrade to Pay As You Go**. On the free account
>    Oracle cannot charge you: your card only proves who you are, and anything beyond the free limits simply
>    doesn't start.
> 2. **Only choose things marked "Always Free-eligible".** Oracle shows this label next to the free choices. Each
>    step below says what to look for.
>
> In the first 30 days Oracle also gives you trial credit and shows paid choices. Ignore them, so nothing changes
> when the trial ends.

**Good to know:**

- Oracle can take back a free server that is almost unused for 7 days in a row. Keep your books on the NAS or
  a PC too, so you can set it up again if that ever happens.
- Sometimes Oracle has no free servers left at that moment and says **Out of host capacity**. Wait an hour or try
  the next day, then click **Create** again.

#### Step 1: Make the Oracle Cloud account

1. Go to [oracle.com/cloud/free](https://www.oracle.com/cloud/free/) and click **Start for free**.
2. Fill in your details. For **Home Region**, choose **South Korea Central (Seoul)**. **You can't change this later**,
   and the free server must be in this region. **Don't choose South Korea North (Chuncheon)**: Oracle doesn't offer the
   free Ampere server there. If Seoul isn't offered, choose **Japan East (Tokyo)** or **Japan Central (Osaka)** instead.
3. Add a credit or debit card (not a prepaid card). Oracle may hold about $1 to check it, and gives it back within a few days.
4. Wait for the email that says your account is ready, and sign in.

#### Step 2: Make the server

1. Click the menu (☰) at the top left, then **Compute > Instances**, then **Create instance**.
2. **Name:** `academy-bookshelf`.
3. **Image and shape:** click **Edit** (or **Change image**):
   - **Image:** choose **Ubuntu**, then **Canonical Ubuntu 24.04** (not "Minimal"). It shows **Always Free-eligible**.
   - **Shape:** click **Change shape > Ampere > VM.Standard.A1.Flex**. It shows **Always Free-eligible**.
     Set **OCPUs** to **2** and **Memory** to **12 GB**. Don't go higher.
4. **Networking:** keep **Create new virtual cloud network** and **Create new public subnet**, and make sure
   **Automatically assign public IPv4 address** is on.
5. **Add SSH keys:** choose **Generate a key pair for me** and click **Save private key**. Keep this file safe
   (for example in Documents). You need it to upload books.
6. **Boot volume:** tick **Specify a custom boot volume size** and type **100** (GB). Anything up to 200 GB is free.
7. Check that the summary on the right says nothing is charged, then click **Create**. After a few minutes it says
   **Running**. Write down the **Public IP address** on the page (for example `140.238.10.20`).

#### Step 3: Open the web ports

1. On the server's page, under **Primary VNIC**, click the **Subnet** name, then **Security** (or **Security Lists**),
   then **Default Security List**.
2. Click **Add Ingress Rules** and fill in:
   - **Source CIDR:** `0.0.0.0/0`
   - **Destination Port Range:** `80,443`
3. Click **Add Ingress Rules**.

#### Step 4: Install the bookshelf

1. At the top right of the Oracle page, click the **Cloud Shell** button (a small `>_` box). A black window opens
   at the bottom.
2. In the Cloud Shell window, click the gear menu (⚙) > **Upload**, and upload the private key from step 2.
3. Paste this, with your public IP instead of `140.238.10.20`, and press Enter. Type `yes` if it asks.

   ```bash
   chmod 600 ~/ssh-key-*.key && ssh -i ~/ssh-key-*.key ubuntu@140.238.10.20
   ```

   You are now on your server. Paste these lines, one block at a time, and press Enter:

   ```bash
   # Let web visitors in (Oracle's Ubuntu blocks them by default)
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
   sudo netfilter-persistent save

   # Install Docker
   curl -fsSL https://get.docker.com | sudo sh

   # Make the book folder and the app folder
   sudo mkdir -p /srv/bookshelf/library
   sudo chown -R 1000:1000 /srv/bookshelf/library
   mkdir -p ~/bookshelf && cd ~/bookshelf

   # Get the server settings
   base=https://raw.githubusercontent.com/moseseng002-lgtm/academy-bookshelf/moses/online
   curl -fsSLO $base/docker-compose.yml
   curl -fsSLO $base/Caddyfile
   curl -fsSL $base/.env.example -o .env
   ```

#### Step 5: Fill in the settings

Type `nano .env` and press Enter. Change each line (use the arrow keys to move):

- `DOMAIN`: the web address (see below).
- `TEACHER_PASSWORD`: the password teachers type. **Make it long**, because this site is on the internet.
- `STUDENT_PASSWORD`: leave it empty. Students use the student link instead.
- `SESSION_SECRET`: any long jumble of letters and numbers.

Press **Ctrl+O**, **Enter**, then **Ctrl+X** to save and close.

**The web address:**

- **Free, no domain to buy.** Use your public IP with dashes and `.sslip.io` on the end. For `140.238.10.20`, that is
  `DOMAIN=140-238-10-20.sslip.io`.
- **Your own address (optional, about $12 a year).** Buy a domain (for example from Cloudflare, Gabia or Namecheap).
  In its **DNS** settings, add an **A record**: name `books`, value your public IP. Then `DOMAIN=books.yourdomain.com`.

#### Step 6: Start it

```bash
cd ~/bookshelf && sudo docker compose up -d
```

Wait a minute, then open `https://` and your address (for example `https://140-238-10-20.sslip.io`) on any computer or
smartboard, in any building. The lock in the address bar means it is secure. It starts again by itself if the server restarts.

To put the books on it:

- **From the bookshelf (easiest).** Log in with the teacher password, then use **Menu > Add a book**, or **Add books from a zip file**
  on the Manage books page, as in [Add a book](#3-add-a-book). Zip your current `library` folder's books and upload them.
- **Many books at once.** Use [WinSCP](https://winscp.net/) on a Windows PC. Choose **SFTP**, host = your public IP,
  user = `ubuntu`, and under **Advanced > SSH > Authentication** pick the private key from step 2 (WinSCP offers to convert it: click **OK**).
  Then drag your book folders into `/srv/bookshelf/library`.

#### Step 7: Give students the audio and videos

Students don't need a password. A teacher opens **Menu > Student link** and clicks **Turn on**. It shows a link and a
QR code. Students open the link, or scan the code with a phone, once. After that they can play every book's audio and
videos on the **Audio** and **Videos** pages, on that phone or computer, for a year. They never see the books' pages or the answers.

If the link gets shared outside the academy, click **Make a new link**. The old link and QR code stop working straight away,
also for everyone who already used them. **Turn off** closes it for students completely.

#### Keep it safe

- Give the teacher password only to teachers, and change `TEACHER_PASSWORD` (in `.env`, then
  `sudo docker compose up -d`) when a teacher leaves.
- Every teacher should set their own PIN on the "Who's teaching?" screen.
- Keep a copy of the books on the NAS or a PC as well.
- If the books carry a publisher's name, remember the site can be reached from anywhere, so keep the teacher password private.

---

## 2. Open it on a smartboard

1. Open the smartboard's web browser (Chrome works best) and go to the address from step 4, such as `http://192.168.0.20:8080`.
2. Type the teacher password. You stay logged in on that smartboard for 30 days.
3. Save it as a bookmark, or **Add to home screen**, so it is one tap away. Or better, install the Android app (below).
4. In a book, tap **Full** in the toolbar for full screen.

### The Android app for smartboards

Nexo and other Android smartboards can have the bookshelf as an app: a bookshelf icon that opens it full screen,
with no address bar. The app shows the bookshelf from the NAS (or PC), so when the bookshelf gets a new version,
the app shows it straight away. There is nothing to update on each smartboard.

Teachers can install it themselves, on each smartboard:

1. Open the bookshelf in the smartboard's browser and tap **Get the app** (on the login page, or in the **Menu**).
   The page is at `http://<bookshelf address>/get-app`, for example `http://192.168.0.20:8080/get-app`.
2. Tap **Download the app**, open the downloaded file, and tap **Install**. If the smartboard asks, allow the browser
   to install apps, then go back and tap **Install** again.
3. Tap **Connect the app** on the same page. The app opens and connects to this bookshelf. (Or open the app and
   type the address the page shows.)

In the app, the smartboard's **Back** button goes back a page. On the bookshelf's first page, it offers
**Change the bookshelf address** and **Close the app**. Logins, drawings and settings are kept, like in a browser.

If a smartboard is managed by your school's IT and blocks installing apps, use **Add to Home screen** in Chrome
instead: it gives an icon too, but opens in Chrome.

**The toolbar**

The toolbar has three groups: drawing tools, teaching tools and view tools. While Pen or Highlight is picked, a small panel of colours and line sizes floats next to it. **Show ▾** opens Spotlight, Cover, Focus and Magnifier. **More ▾** opens Clear page, Bigger, Smaller, Typing boxes, Move toolbar and Edit buttons.

**Zoom with two fingers:** pinch out to zoom in and pinch in to zoom out, in any tool (also with a trackpad pinch on a laptop). Drawings sit on top of the typing boxes, and tapping a typing box in Move mode brings up the keyboard.

| Button | What it does |
| --- | --- |
| Move | Normal mode. Tap play buttons and typing boxes, swipe to turn pages, drag a zoomed page around. |
| Pen / Highlight | Write or highlight. Pick a colour and a line size next to it. |
| Eraser | Touch a line to remove it. |
| Undo | Take back the last change. |
| Show ▾ → Spotlight | Darken everything except a circle. Drag the circle. Use Smaller and Bigger to change its size. |
| Show ▾ → Cover | Pull the orange handle down or up to hide or show part of the page. |
| Show ▾ → Focus | Drag a box around an activity and it fills the screen. Buttons, answer boxes and pens still work. **Fit** goes back. |
| Show ▾ → Magnifier | A round lens that shows the page bigger. Drag it over the part you want. |
| Answers | Show or hide the answers on this book (teachers only, and only if the book has answers). |
| Fit | Go back to the whole page after zooming. |
| Pages | Switch between one page and two pages. |
| Full | Full screen on and off. |
| More ▾ → Clear page | Clear all drawings on the pages you see. |
| More ▾ → Bigger / Smaller | Zoom in steps, for when two fingers are not handy. |
| More ▾ → Typing boxes | Hide or show the boxes for typing answers on the pages. Remembered on that smartboard. |
| More ▾ → Move toolbar | Move the toolbar to the bottom, left or right. |
| More ▾ → Edit buttons | Add, move, change or delete sound, video and answer buttons (teachers only). See [section 4](#4-add-play-buttons-and-answers). |

**The top bar of a book**

| Button | What it does |
| --- | --- |
| ☰ (next to Books) | Units, Pages and Bookmarks: jump to a unit, tap a small picture of any page, or open a bookmarked page. |
| Workbook / Student Book | Opens the same unit in the other book of the pair. It appears when the shelf has both books, for example "Bridging Course 6 Student Book" and "Bridging Course 6 Workbook". |
| Bookmark | Keeps this page in the Bookmarks list (saved on this smartboard). |
| Menu | Focus, Magnifier, sticky notes (teachers), and the class tools. |

**Sticky notes (teachers):** Menu > **Add a sticky note**, then tap the page. Type in the note, drag it by its top bar,
change its colour with the dot, make it small with the note icon, or delete it with the cross. Notes are saved on that
smartboard only, and students never see them. Menu > **Show or hide my notes** hides them during class.

**A-B repeat:** in the sound player, tap **A-B** where the part should start, then tap again where it should end. That part
plays again and again. Tap a third time to stop.

**Class tools** (in the Menu on every page): a **Timer** with a sound at the end, a **Name picker** that picks a student at
random (type your class lists once; they are saved on that smartboard), a **Scoreboard** for 2 to 6 teams, and a
**Whiteboard** with blank, lined, grid and 4-line handwriting paper. Each tool opens in a small window you can drag.

**Sections:** the top bar has **Books**, **Videos**, **Audio** and **Teacher resources** (teachers only).
When the window is narrow, the academy name gets smaller, then shows only the logo, then the buttons move to a second row.
On Videos, Audio and Teacher resources, tap a heading (a book, a group or a unit) to fold its list away or open it again;
**Open all** and **Close all** do every heading at once. Each smartboard remembers which ones are closed.
**Audio** lists every book's tracks by unit, with the page each track belongs to, plus any audio added on that page.
Its player has Slow / Normal / Fast, Repeat, **Play all** (plays the next track when one ends), Open page, and the
read-along Video when a track has one. The home page also shows **Continue where you left off** with the last books
opened on that smartboard.
On Books, the tabs pick a shelf (or a level, when all books are on one shelf).
**Videos** shows every book's own videos (from its `video` folder) and any videos added on that page, for teachers and students.
**Teacher resources** holds worksheets, tests and other files (PDF, Word, PowerPoint, Excel, Hangul, pictures, sound) that only
teachers can see. **Tests** (also in the Menu) is the same for tests and quizzes, and also shows any Teacher resources file with "test", "quiz" or "시험" in its name, with **View** and **Print** buttons:
Print opens the print window straight away for a PDF or a picture. On these pages teachers can add files in groups,
such as "Bridging Course 1", and remove them. A zip with a `Tests` folder (for example `Tests/Bridging Course 6/Unit 1 Test.pdf`)
dropped on **Manage books** fills the Tests page.
These files are kept in the `_resources` folder inside the library (`videos`, `audio`, `teacher` and `tests`).

Keyboard (if the smartboard has one): left and right arrows turn pages, `+` and `-` zoom, `0` fits, `f` is full screen,
`Esc` closes the spotlight or cover.

**Today's lesson.** Tap the pin in the top left of a cover (or **Pin to Today's lesson** in a book's details) and the book
goes to the **Today's lesson** row at the very top of the Books page, numbered in the order you pinned them (up to 9).
Tap a book there to open it, the X to unpin it, or **Clear** to empty the row (each with Undo). The row follows a
teacher with a profile to every smartboard.

**Collections** (teachers). Make your own groups of books, such as "This Week's Unit", "Fast Finishers" or "Holiday
Picks": tap **New collection** (later **Collections**) at the end of the shelf pills. Each collection becomes a pill you
can tap to show only its books. To add a book, tap the bookmark button under the (i) on its cover, or press `C` on a
selected book, and tick the collections it belongs in (a book can be in several). The same checklist is in each book's
details. **Collections** also renames and deletes them (with Undo) and has **Export JSON** / **Import JSON** to back
them up or move them to another computer (importing only adds, it never deletes). They are kept in this browser, and
with teacher profiles they follow the teacher to every smartboard.

**Warm-up / discussion starters** (teachers). A book's details show three quick questions for the start of class: a
cover prediction, an opening question about the book's topic, and a theme or character tie-in. They are made on the
computer from the book's title, shelf, tags and level (simpler for level 1-2 and phonics, more open for level 5 and up);
**New ideas** shows others. Save any of them to **My questions** to edit it, or write your own; they are kept for that
book. **Project on screen** shows one question in giant type on a plain screen for the whole room: arrows go to the
next question, the corner button makes it full screen, and `Esc` or X closes it.

Keyboard on the Books page (shortcuts never fire while you type in a box; press `?` to see them all on screen):

| Key | What it does |
| --- | --- |
| `/` or `Ctrl`+`K` (`⌘`+`K` on a Mac) | Jump to the search box. `Ctrl`+`K` also works while you are typing in another box. |
| `Enter` in the search box | Open the first book found. |
| `↓` in the search box | Move to the books. |
| `1` to `9` | Open that book from Today's lesson. |
| Arrow keys, `Home`, `End` | Move between books (Today's lesson, Continue, then the shelves). `Enter` opens the book. |
| `P` | Pin or unpin the selected book. |
| `I` | Show the selected book's details. `Enter` there opens the book. |
| `C` | Add the selected book to a collection (teachers). |
| `Esc` | Closes only the top thing each time: a drawer, else a menu, else clears the search, else shows all books again (with Undo). |
| `?` | Show the keyboard shortcuts. Also under **Display > Keyboard shortcuts**. |

---

## 3. Add a book

**The easy way: from the bookshelf.** Log in with the teacher password, open **Menu > Add a book**, type the title,
choose the PDF, and tap **Add book**. You can add the sound and video files at the same time, one by one or a whole
folder at once. **Menu > Manage books** lists every book. There you can change a book's title, shelf and level, add more
files, or delete it. A deleted book is moved into a hidden `#deleted` folder in the library, so it can be brought back.

**Teachers' own profiles:** after the teacher password, the bookshelf asks **Who's teaching?** Each teacher taps
their name and types their 4-number PIN (the first time, tap **Add a teacher**). Each teacher's recent books, last pages,
bookmarks, sticky notes and class lists are saved on the bookshelf computer, so they follow that teacher to any smartboard.
**Menu > Switch teacher** changes teacher without logging out. **Forgot my PIN** sets a new one with the teacher password.
Profiles are kept in the library's hidden `#data` folder (or the folder named by `DATA_DIR`). Students are not asked.

**English side and Korean side:** the header has an **English | Korean** switch. Each side has its own books, videos,
audio and teacher resources. When a teacher is added, pick **English teacher** or **Korean teacher**, and the bookshelf
opens on that side for them. Books added while on the Korean side go to the Korean side. To move a book, open
**Manage books > Details** and change **Side**. Korean videos, audio and resources live in `_resources/korean/`.

**Korean menus:** menus and buttons are in English. **Menu > 한국어로 보기 (Korean)** shows the whole site in Korean,
and **Menu > English (영어로 보기)** goes back. Korean teachers start in Korean. Each teacher's choice is remembered.
Book pages, book titles and file names are never changed. The log in and "Who's teaching?" pages have a 한국어 button in the corner.

**Drop books here:** at the top of **Manage books** there is a big box. Drag one or more book folders from your
computer and drop them in it (or tap **Choose a folder**). You can also drop a zip file, or one PDF together with its
sound and video files. Each book's PDF, book.json, cover, and audio and video folders are added just like a zip.
A folder called **Teacher resources** (with one folder per group inside) goes to the Teacher resources page.

**Book zips:** for a ready-made zip, such as *ODBC6 books for the bookshelf.zip*, use **Add books from a zip file** on the
Manage books page. Every book in the zip is added. A book that is already on the shelf is updated: files with the same name are
replaced, and the old book.json is kept as book.json.bak.

> On a NAS with Container Manager, the bookshelf can only add books if the library folder is not read-only.
> In docker-compose.yml, remove `:ro` from the end of the `volumes` line, then rebuild the project.
> On a Windows PC this already works.

**By hand:** each book is **one folder** inside `bookshelf/library`. The simplest book is a folder with just a PDF in it:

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
| `shelf` | Books with the same shelf name sit together on the bookshelf. (`series` works too.) |
| `level` | A small label under the book, such as "Level 2". |
| `description` | A few sentences about the book (or notes for teachers), shown in its Details drawer, on its back cover (the Flip button) and in the Spotlight. Search looks through it. |
| `featured` | `true` to show the book in the Spotlight at the top of the bookshelf, even before anyone has opened it. |
| `tags` | Extra words for the search, such as `["phonics", "songs"]` or `"phonics, songs"`. |
| `pdf` | The PDF's file name, if the folder has more than one PDF. |
| `cover` | The cover picture's file name, if it is not called `cover.jpg`. |
| `order` | A number to sort books on a shelf (1 comes first). |
| `spread` | `false` to open the book one page at a time. |
| `pageOffset` | If the printed page numbers are different from the PDF page numbers. For example, if printed page 1 is the 3rd page of the PDF, use `2`. Then teachers can type the printed page number to jump to it. |
| `units` | The unit list for the Units menu and the Workbook / Student Book button, such as `[{ "title": "Unit 1", "page": 6 }]`. `tools/add_units.py` can make it from the PDF. |
| `companion` | The folder name of the other book of a pair, if the titles do not say "Student Book" and "Workbook". |
| `hotspots` | The play buttons (next section). |
| `answers` | The answers (next section). |

A few rules for `.json` files, because one small mistake stops the file from working:
text goes in "double quotes", items in a list are separated by commas, and there is **no comma after the last item**.
If the file has a mistake, the book shows a red **Check book.json** label on the shelf. You can paste the file into
[jsonlint.com](https://jsonlint.com/) to find the mistake.

Every setting is optional. A missing one, or one of the wrong kind (a number where text belongs, a list where
there should be one name), simply gets its normal value, and a file saved by Windows Notepad is fine.
If `pdf` names a file that is not in the folder, the first PDF in the folder is shown and the label explains why.
When you replace a book's PDF or cover between classes, every smartboard shows the new one on the next refresh.

---

## 4. Add play buttons and answers

You can add buttons right on the page, without editing any files. Log in with the **teacher** password.

There are four kinds of button:

| Button | Colour | What it does |
| --- | --- | --- |
| Sound | orange | Plays a listening track in the audio player. |
| Video | teal | Plays a video full size. |
| Answers | green, with a tick | Shows that activity's answers in a big box. **Only teachers see these buttons.** |
| Web link | navy | Opens a web page. |

### Add a button

1. Open the book and go to the page.
2. Tap **More ▾** in the toolbar, then **Edit buttons**. The buttons on the page get a yellow dotted outline.
3. Tap the page where the new button should go. A box opens.
4. Choose **Sound**, **Video**, **Answers** or **Web link**.
   - **Sound or Video:** choose the file from the list. If it isn't there yet, tap **Upload a sound file from this computer**
     (or **video**) and pick the MP3 or MP4. It is copied into the book's `audio` or `video` folder for you. Tap **Test** to check it.
   - **Answers:** type or paste the answers.
   - **Web link:** type the web address.
5. Type the **text on the button**, such as the track number `1.05` or the activity letter `B`.
6. Tap **Save**.

### Answer boxes on the page

An answer button can also have **answer boxes** that sit over the blanks on the page:

- The empty boxes have a dotted outline. Anyone can tap a box and **type** an answer (handy for students at the board).
  Typed answers are not saved; they disappear when you turn the page.
- Teachers see a small **eye** in each box. Tap it to show that one answer.
- Tap the green **answer button** to fill in every box for that activity. Tap it again to empty them.
- The **Answers** menu in the toolbar works on the pages you see:
  - **Check answers** marks each typed, ticked or circled answer with a green ✓ or a red ✗ and says how many are right.
    Spelling must match, but capitals and punctuation do not, and `big / large` accepts either word. Long answers
    (more than 8 words) are left for the teacher to check. Students can check too: the server marks their answers
    without sending them the answer key.
  - **Show all answers** (teachers) fills in every box and draws the matching lines. **Hide all answers** takes them off again.
  - **Delete my answers** empties the boxes. **Answer buttons** (teachers) shows or hides the small answer buttons.

To add boxes, tap **Buttons**, tap the answer button (or make a new one), type the answers like `1 family 2 friend 3 sister`,
then tap **Draw answer boxes on the page**. The bar at the top shows the next answer. Drag over each blank to draw its box
(or just tap the blank for a standard size box), and the answers go in one by one. Drag a box to move it, drag its orange
corner to resize it, tap it to change its answer, or tap its red × to delete it. Tap **Done** to save.

### Change, move or delete a button

While **Buttons** is on:

- **Drag** a button to move it. It is saved when you let go.
- **Tap** a button to change its file, text or page, or to **Delete** it.

Tap **Move** (or **Buttons** again) when you are finished.

A **grey** button means its file is missing from the book folder. Tap **Buttons**, tap the grey button, and upload or choose the file.

Everything is saved in the book's `book.json` file. The previous version is kept as `book.json.bak`, just in case.

> **Using Container Manager (Option A)?** The book folder is connected read-only there, so saving buttons doesn't work.
> In docker-compose.yml, remove `:ro` from the end of the `volumes` line, then rebuild the project.

### Answer and audio buttons for the Bridging Course books

For the academy's own Bridging Course books, the answers are already in the Teacher's Guide. The script
`tools/odbc1_buttons.py` reads the guide and makes a `book.json` for the Student Book and the Workbook. That file has an answer button
for every activity that has answers, and a sound button for every audio track the guide lists. Copy each `book.json` into the
matching book folder on the NAS, replacing the old one, and refresh the book.

- Each answer button sits at the end of its activity's instruction line, each sound button right after the printed track
  number, and each video button after "Watch the video". Where the number of blanks (or answer squares) matches the number
  of answers, the button also gets answer boxes over them. The rest show their answers in the box at the bottom of the
  screen, and you can add boxes yourself.
- Pages that say "Watch the video" get a video button that expects `video/unit-1.mp4`, `video/unit-2.mp4`, and so on,
  in the Student Book's folder.
- Sound buttons point at the tracks in the book's `audio` folder. Give the script that folder with `--audio` and it finds
  each track by the number in its file name (for example `audio/Unit_1/Track_1-02_Words.mp3`). Without it, the buttons
  expect `audio/1-02.mp3`, `audio/1-03.mp3`, and so on. Until a track is there, its button is grey.
- Buttons grow and shrink with the page, so they cover the same part of the page on a laptop and on a smartboard.
- Every write-on line, empty answer box and empty chart cell gets a box students can type in, even when the answer key has
  no answer for it (for example "Write about you"). Those write-in boxes have no answer button.
- Check boxes become tick boxes: tap once for ✓, twice for ✗, three times to clear. Showing the answers puts the right mark in red.
- Choices like "Yes / No", "True / False", "Do / Does" or "Circle the odd one out" become words you tap to circle.
  Showing the answers circles the right word in red.
- Sound buttons can have a read-along video too: give the script the folder with `--read-along BOOK_FOLDER/video/read-along`
  and each sound button gets the video with the same track number. A **Video** button then shows in the audio player.
- Matching activities with dots ("Match the owners to their pets") draw red lines between the right dots when the answers are shown.

### Bridging Course 6 (ODBC6)

`tools/odbc6_buttons.py` does the same for Bridging Course 6, from its "SB/WB Answer Key and Scripts" PDF:

```
python3 tools/odbc6_buttons.py ODBC6_SB_WB_Answer_Key_and_Scripts.pdf OUT_DIR --student-book ODBC6_Student_Book.pdf --workbook ODBC6_Workbook.pdf
```

- Answer buttons and boxes come from the "pN A ..." lines of the answer key.
- Each "♫ Teacher" or "♫ Script" mark gets a sound button for `audio/Unit_N/Track_N-NN_Name.mp3` (grey until the
  recording is in the book's `audio` folder). Each "♫ Video" mark gets a video button for `video/unit-N.mp4`.
- Listening activities also get a **Script** button for the teacher, with the audio script to read aloud.

**Unit lists:** `tools/add_units.py "path/to/Book folder" --write` finds where each unit starts and saves the list in book.json,
for the Units menu and the Workbook / Student Book button. For a Workbook, add `--titles-from "path/to/Student Book folder"`
to use the Student Book's unit names.

### Books from Claudi's Digital Bookshelf (MLI, LUA, GIIL)

`tools/import-mli.js` brings the books of Claudi's Digital Bookshelf into the bookshelf, with their sound buttons,
read-along videos, web links and answers. Unzip `MLI_Digital_Bookshelf.zip` (and `MLI_Starter_Videos.zip` for Moses
Starter English) next to the bookshelf folder. Then, in the `academy-bookshelf` folder (it is in the
`academy-bookshelf.zip` download too), run:

```
node tools/import-mli.js ../MLI_Digital_Bookshelf LIBRARY_FOLDER --videos ../MLI_Starter_Videos
```

`LIBRARY_FOLDER` is the folder with your books (the `LIBRARY_DIR` setting). Then refresh the bookshelf.

- Each book becomes a folder named `mli-<book>` (for example `mli-giil-sb`) with `book.pdf` (the page pictures, at full
  quality), `cover.jpg`, `book.json` and only the audio and video files that book uses.
- Add `--only giil,lua` to bring in some courses only. The LUA and GIIL zips are parts of the MLI one, so the MLI folder is enough.
- Sound buttons sit where Claudi put them. Pages of Moses Starter English, whose tracks belong to the whole page, get a
  column of sound buttons in the right margin.
- Each page with answers gets one **p12**-style answer button at the top right. It holds the typing boxes, tick boxes,
  words to circle (circling one word clears the others of the same question) and matching lines. Claudi's answer-key and
  quiz pop-ups become **Key** buttons.
- Moses Starter English videos go to the book's `video` folder, so they are listed on the Videos page. Course audio and
  videos that no page uses go to `_resources/audio/<course>` and `_resources/videos/<course>`.
- Running it again replaces the `mli-` book folders, so changes made to their buttons in the bookshelf are lost.
  Nothing else in the library is touched.
- The Oxford books are for the academy only: keep the bookshelf behind its passwords and on the academy network.

### Doing it by hand in book.json

You can also type buttons into `book.json` yourself. Each button is one line in the `hotspots` list:

```json
"hotspots": [
  { "page": 12, "x": 48.5, "y": 20.1, "type": "audio", "file": "audio/1-01.mp3", "label": "1.01" },
  { "page": 14, "x": 30, "y": 62, "type": "video", "file": "video/unit1-song.mp4", "title": "Unit 1 song" },
  { "page": 15, "x": 6, "y": 40, "type": "answer", "label": "B", "text": "1 c  2 a  3 b" }
]
```

| Setting | What it means |
| --- | --- |
| `page` | Which page of the PDF. |
| `x`, `y` | Where on the page, in percent from the left and from the top. |
| `type` | `audio`, `video`, `answer` or `link` (a web page). |
| `file` | The file inside the book folder, such as `audio/1-01.mp3`. |
| `text` | For `answer` buttons: the answers to show. |
| `fields` | For `answer` buttons: answer boxes on the page, each `{ "x", "y", "w", "h", "text" }` in percent (top-left corner, width, height). |
| `fields[].kind` | Optional: `"tick"` for a tick box (✓ / ✗) or `"circle"` for a word to circle. A circle box with `text` is the right choice. |
| `video` | For `audio` buttons: an optional read-along video (path in the book folder), opened from the audio player. |
| `lines` | For `answer` buttons: lines drawn when the answers are shown, each `{ "x1", "y1", "x2", "y2" }` in percent. |
| `url` | For `link` buttons only: the web address to open. |
| `label` | Short text on the button, such as a track number. Leave it out for an icon only. |
| `title` | The name shown in the audio player or the answer box. |

### Answers written on the page

`book.json` can also have an `answers` list. These answers appear in red, right on the page, when a teacher taps **Answers** in the toolbar.
The sample book uses them:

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

When the app is improved here on GitHub, a new version is built automatically.

**Option A (Container Manager):** automatic every night, if you did [Step 5](#step-5-let-it-update-itself-every-night).
To update straight away, select the **Update Academy Bookshelf** task in **Task Scheduler** and click **Run**. Or by hand:

1. Open **Container Manager > Project**, select **academy-bookshelf**, and click **Stop**.
2. Open **Image**, select `ghcr.io/moseseng002-lgtm/academy-bookshelf`, and click **Delete**.
3. Go back to **Project**, select **academy-bookshelf**, and choose **Action > Build**.
   It downloads the newest version and starts it again.

**Options B and C (Node.js on the NAS, or the Windows app):** automatic. Each time it starts, it checks for a new
version and updates itself, keeping your `settings.json`. On the PC, close the black window and start **Academy Bookshelf**
again. On the NAS, restart the NAS. (Copies from before the Windows app: download
[academy-bookshelf.zip](https://github.com/moseseng002-lgtm/academy-bookshelf/releases/latest/download/academy-bookshelf.zip)
once, copy the new files over the old ones **but keep your `settings.json`**, and from then on start **Academy Bookshelf**.)

**The Android app on the smartboards:** nothing to do. It always shows the bookshelf's newest version.

**Option D (online server):** open **Cloud Shell** on the Oracle page, connect to the server as in step 4 (the `ssh` line), and paste:

```bash
cd ~/bookshelf && sudo docker compose pull && sudo docker compose up -d
```

Your books, passwords and settings are kept. Drawings on smartboards are kept too.

---

## 6. Good to know

- **The student link** (Menu > Student link) works the same on the NAS or a PC, but there only inside the academy's network.

- **Keep books off GitHub.** This repository is public. Publishers' books and audio belong only on the NAS,
  never in this repository. Only the made-up sample book is stored here.
- **Inside the academy only, unless you choose option D.** On the NAS or a PC, the bookshelf works on the academy's
  network. Do not open port 8080 on the router to the internet: it has no https there. To use it from every building
  or from home, use [an online server](#option-d-an-online-server), which adds https.
- **Drawings are saved on each smartboard**, in that browser. They are not shared between rooms, and clearing
  the browser's data removes them.
- **Backups.** Your books are normal files on the NAS, so include the `bookshelf` folder in your usual NAS backup
  (for example Hyper Backup).
- **Big PDFs.** Large scanned PDFs (hundreds of MB) open more slowly on older smartboards. Saving the PDF with
  "reduce file size" or 150 to 200 dpi images makes pages turn faster.
- **Seasons and the background effect.** Under Display, pick a Season (or Auto by date) and turn the Background
  effect on or off. The effect is a few slow, see-through flakes behind the books: it never covers a book or a
  button and never takes a tap. It stays off on a computer set to show less motion, and it never runs in the reader.
  To change which dates count as which season or holiday, edit `SEASON_MONTHS` and `HOLIDAYS` at the top of
  `public/js/seasons.js` (Christmas, Dec 1 to 31, shows Holiday). Holidays that move each year, like Seollal, can be
  added for one year with full dates.
- **Soft sounds (off until you turn them on).** The speaker button in the top bar turns on very quiet sounds for a
  drawer opening, choosing a shelf pill and the Name picker landing on a name. They are made by the browser (no
  sound files, so nothing to download over the network), are never played while a book's audio or video is playing,
  and never play in the reader. The choice is kept on that smartboard. The Timer's end-of-time ding is separate and
  always rings, as before. To change a sound, edit `SOUNDS` at the top of `public/js/sounds.js`.
- **Using publishers' materials.** Check that your licence for a book allows showing a digital copy in class.

---

## 7. If something does not work

### Before class: a 2-minute check

1. **On the bookshelf computer:** the black window (or Container Manager) says **running**, and shows the address,
   for example `http://192.168.0.35:8080`. If the address is different from yesterday, the computer needs a fixed IP address.
2. **On the smartboard:** open that address. Log in, open a book, turn a page and press a play button.
3. **Health check:** on any device, `http://192.168.0.35:8080/healthz` shows `{"ok":true}`. If this opens but the
   bookshelf does not, the network is fine and the problem is in the browser (try a refresh).
4. **Student link (if you use it):** Menu > Student link, scan the QR code with a phone **on the academy Wi-Fi** and play a track.
5. **Second building:** open the same address there too. If it does not open, that building's network is separate
   (see the table below).

The bookshelf needs no internet during class. Its font, PDF reader and QR codes all come from the bookshelf computer,
so a slow or blocked internet connection does not change anything. Only links to websites that teachers added to a book
need the internet.

| Problem | Try this |
| --- | --- |
| Opens on the bookshelf PC but not on smartboards | Windows has the academy network set as **Public**, or the firewall blocked Node.js. Set the network to **Private** (Settings > Network & internet). Or, in **Command Prompt (Admin)**, run `netsh advfirewall firewall add rule name="Academy Bookshelf" dir=in action=allow protocol=TCP localport=8080` |
| Opens on some devices but not on phones or tablets | They are on a guest Wi-Fi, which usually cannot see other devices. Join the academy's main Wi-Fi. |
| Works in one building but not the other | The buildings are on separate networks. Ask whoever looks after the network to let the second building reach the bookshelf computer on port 8080, or use [an online server](#option-d-an-online-server). |
| The address stopped working one morning | The computer got a new IP address. Read the new one in the black window, and ask for a **fixed IP address** (DHCP reservation). |
| "Port 8080 is already in use" in the black window | The bookshelf is already running in another window. Close the extra window, or change `PORT` in settings.json. |
| The browser says "Not secure" | Normal inside the academy (`http://`). Never type `https://` for the NAS or PC address: that does not open. Only the online server uses https. |
| The page does not open at all | Check the project says **Running** in Container Manager (or, on a PC, that the black window is open). Check the address and the `:8080` at the end. Make sure the smartboard is on the academy network, not a guest Wi-Fi. |
| "Port already in use" when building the project | Something else on the NAS uses 8080. In docker-compose.yml change `"8080:3000"` to `"8090:3000"` and use `:8090` in the address. |
| Container Manager cannot download the image ("denied" or "not found") | The image may not be public yet. On GitHub, open your profile, **Packages**, **academy-bookshelf**, **Package settings**, and set **Change visibility** to **Public**. |
| The bookshelf is empty | The `volumes` line in docker-compose.yml must point at your **library** folder. Each book must be a folder with a PDF inside it. |
| A book shows **Check book.json** | The book.json file has a typing mistake. See [The book.json file](#the-bookjson-file). |
| A play button does nothing | Check the `file` name in book.json matches the real file exactly, including capital letters and `.mp3`. |
| Everyone has to log in again every day | Set `SESSION_SECRET` in docker-compose.yml, then rebuild the project. |
| PC: "settings.json has a mistake in it" | Check every setting is in "double quotes", lines end with a comma except the last, and `LIBRARY_DIR` uses `/` not `\`. |
| PC: the bookshelf is empty | Check `LIBRARY_DIR` in settings.json. Open the NAS folder in File Explorer once after the PC starts, so Windows remembers the login. |
| Too many wrong passwords | After 10 wrong tries the login waits 10 minutes. |

To see what the app is doing: **Container Manager > Container > academy-bookshelf > Log**.

---

## 8. For developers

The app is deliberately small, with no build step:

| Path | What it is |
| --- | --- |
| `server.js` | The web server (Node.js + Express): login, book list, sending files. |
| `public/` | The website: `index.html` (shelf), `reader.html` (reader), `login.html`, `css/`, `js/`. |
| `public/css/theme.css`, `public/js/ui.js` | The look of the bookshelf pages: colours for Light, Dark and High contrast, drawers and dialogs, the top bar. The Inter font is in `public/fonts/` (no internet needed). |
| `public/css/seasons.css`, `public/js/seasons.js` | Seasons and holidays: the seasonal colours (checked for WCAG AA contrast), Auto by date, and the background effect (one canvas behind the page, at most 60 shapes and 30 frames a second). |
| `public/js/sounds.js` | Soft interface sounds, off by default: a few quiet tones made with the Web Audio API (no sound files). Skipped while any audio or video is playing. |
| `public/js/reader.js` | The reader and all smartboard tools. Uses [PDF.js](https://mozilla.github.io/pdf.js/) to draw pages. |
| `sample-library/` | The sample book. `tools/` has the script that made its PDF. |
| `test/` | Server tests (`npm test`). |
| `Dockerfile`, `docker-compose.yml` | The container recipe and the NAS settings. |
| `online/` | Settings for an online server: the app behind [Caddy](https://caddyserver.com/), which adds https. |
| `desktop/launcher.js` | The Windows app (`Academy Bookshelf.exe`): Node.js with this file built in. Checks for updates, makes `settings.json`, starts `server.js` and opens the browser. `tools/build-desktop.js` builds it; `tools/test-windows-app.ps1` checks it on Windows. |
| `android/` | The Android app: a full-screen WebView onto the bookshelf (`MainActivity.java`, no other packages). Build with `gradle -p android assembleRelease`. |
| `public/get-app.html`, `apps/` | The **Get the app** page; the release build puts `academy-bookshelf.apk` in `apps/`. |
| `.github/workflows/docker.yml` | Tests the code, builds the Android and Windows apps (and starts the Windows app on Windows), and publishes the container image and the `latest` release. |

Run it on your own computer (needs [Node.js](https://nodejs.org/) 20 or newer):

```bash
npm install
TEACHER_PASSWORD=teacher npm start
# open http://localhost:3000 and log in with "teacher"
```

It reads books from `sample-library/` unless you set `LIBRARY_DIR` to another folder.

Settings (environment variables): `TEACHER_PASSWORD`, `STUDENT_PASSWORD`, `SESSION_SECRET`, `SITE_NAME`,
`LIBRARY_DIR`, `PORT` (default 3000), `SESSION_DAYS` (default 30), `TRUST_PROXY` (behind a reverse proxy: the number of proxies, for example `1`; login cookies are then marked Secure on https).
The same settings can go in a `settings.json` file next to `server.js` (see `settings.example.json`); environment variables win.
`start-bookshelf.sh` (NAS Task Scheduler) and the Windows app start it without Docker (`start-bookshelf.bat` is the
older Windows starter, which needs Node.js). The workflow also publishes `academy-bookshelf.zip` (app with its packages and
the Windows app included, plus a `version.json` the updater compares) and `academy-bookshelf.apk` as the `latest` GitHub release.

**Android app signing.** Without secrets, each build is signed with a new test key, so installing a newer app over an
older one fails until the old one is uninstalled (the app rarely changes, so this seldom matters). To sign every build
with one key, make one (`keytool -genkeypair -keystore bookshelf.keystore -alias bookshelf -keyalg RSA -validity 10000`)
and add two repository secrets: `ANDROID_KEYSTORE_BASE64` (the file, base64) and `ANDROID_KEYSTORE_PASSWORD`.

**Ideas for later:** teacher and student accounts, voice recording to compare with the track, checking students'
answers, and saving drawings, notes and bookmarks on the NAS so they follow the teacher between rooms.
