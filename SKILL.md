---
name: install-dev-clis
description: Install and verify the CLIs this web app team needs (Firebase CLI, Google Cloud CLI, Git, GitHub CLI), then walk the human through signing in. Use when setting up a new dev machine for the AIC project, or when any of firebase/gcloud/git/gh is missing.
---

# Install dev CLIs for the AIC project

Goal: `firebase`, `gcloud`, `git` and `gh` are installed, on PATH, and signed in to the developer's own accounts.

## 1. Check what is already installed

Run this first and only install what prints `MISSING`:

```bash
for c in firebase gcloud git gh node; do printf "%-9s " "$c"; command -v "$c" >/dev/null && "$c" --version 2>/dev/null | head -1 || echo MISSING; done
```

## 2. Install what is missing

Detect the OS (`uname -s` → `Darwin` = macOS, `Linux` = Linux; on Windows use PowerShell) and use only that section.

### macOS (Homebrew)

If `brew` is missing, stop and ask the human to install it from https://brew.sh (it needs their password).

```bash
brew install git gh node direnv
brew install --cask gcloud-cli
npm install -g firebase-tools
```

### Linux (Debian/Ubuntu)

```bash
sudo apt-get update && sudo apt-get install -y git direnv curl ca-certificates gnupg apt-transport-https
```

GitHub CLI (official apt repo):

```bash
sudo mkdir -p -m 755 /etc/apt/keyrings
curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg | sudo tee /etc/apt/keyrings/githubcli-archive-keyring.gpg >/dev/null
sudo chmod go+r /etc/apt/keyrings/githubcli-archive-keyring.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" | sudo tee /etc/apt/sources.list.d/github-cli.list >/dev/null
sudo apt-get update && sudo apt-get install -y gh
```

Google Cloud CLI (official apt repo):

```bash
curl -fsSL https://packages.cloud.google.com/apt/doc/apt-key.gpg | sudo gpg --dearmor -o /usr/share/keyrings/cloud.google.gpg
echo "deb [signed-by=/usr/share/keyrings/cloud.google.gpg] https://packages.cloud.google.com/apt cloud-sdk main" | sudo tee /etc/apt/sources.list.d/google-cloud-sdk.list >/dev/null
sudo apt-get update && sudo apt-get install -y google-cloud-cli
```

Firebase CLI (standalone binary, no Node needed):

```bash
curl -sL https://firebase.tools | bash
```

### Windows (PowerShell, winget)

```powershell
winget install --id Git.Git -e
winget install --id GitHub.cli -e
winget install --id Google.CloudSDK -e
winget install --id OpenJS.NodeJS.LTS -e
```

Open a new terminal so PATH updates, then:

```powershell
npm install -g firebase-tools
```

## 3. Verify

Re-run the check from step 1. Every line must show a version. If one still says `MISSING`, open a new shell (PATH refresh) and check again before reinstalling.

## 4. Sign in (the human must do this)

These commands open a browser for Google/GitHub sign-in. You cannot complete them for the human. Run each one in a terminal the human can see, or ask them to run it, and wait until they confirm:

```bash
gh auth login --web
gcloud auth login
firebase login
```

Ask the human for their name and email, then set the git identity:

```bash
git config --global user.name "<their name>"
git config --global user.email "<their email>"
```

### Using more than one Google account

If the human already uses Firebase with another Google account, don't replace the global login. Add the second account, then pin it to the project folder:

```bash
firebase login:add
cd <project folder>        # must contain firebase.json
firebase login:use <email>
```

Only run `firebase login:use` inside a folder that contains `firebase.json`. Anywhere else it changes the global default account instead.

### Point gcloud at the project in the repo folder

The repo's `.envrc` makes gcloud use a configuration named `aggie-furniture-plus` while inside the folder (via direnv). Create it with the human's own account:

```bash
gcloud config configurations create aggie-furniture-plus --no-activate
gcloud config set account <their email> --configuration aggie-furniture-plus
gcloud config set project aggie-furniture-plus --configuration aggie-furniture-plus
```

direnv only works after its hook is in the shell startup file. Ask the human to add it (don't edit their shell files yourself), then open a new terminal:

```bash
echo 'eval "$(direnv hook zsh)"' >> ~/.zshrc   # bash users: direnv hook bash >> ~/.bashrc
```

Then, in the repo folder, run `direnv allow .` and check that `gcloud config list` shows `project = aggie-furniture-plus`.

On Windows (no direnv), run `gcloud config configurations activate aggie-furniture-plus` while working on this project instead.

## 5. Confirm access to the shared project

```bash
firebase login:list
gh auth status
gcloud auth list
firebase projects:list
```

The team's Firebase project ID is `aggie-furniture-plus`. If it is not in `firebase projects:list`, the project owner must add the human's Google account in Firebase console → Project settings → Users and permissions. Tell the human to ask for that. Do not try to grant access yourself.

## Done when

- All four CLIs print a version.
- `gh auth status`, `gcloud auth list` and `firebase login:list` show the human's own accounts.
- `git config --global user.email` is set.
- `aggie-furniture-plus` appears in `firebase projects:list`.
- In the repo folder, `gcloud config list` shows `project = aggie-furniture-plus`.
