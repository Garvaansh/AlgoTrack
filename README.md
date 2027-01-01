<div align="center">

<img src="resources/logo.svg" alt="AlgoTrack logo" width="72" height="72">

# AlgoTrack

**Less time organizing. More time solving.**

A desktop application for tracking DSA practice, organizing problems, and learning through YouTube playlists.

![Version](https://img.shields.io/badge/Version-1.0.1-910A67?style=for-the-badge)
![Platform](https://img.shields.io/badge/Platform-Windows-3C0753?style=for-the-badge&logo=windows&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-720455?style=for-the-badge)

[About](#about) · [Features](#features) · [Getting Started](#getting-started) · [Building](#building) · [License](#license)

</div>

## About

Between following DSA roadmaps, watching tutorials, solving problems across different platforms, and remembering where I left off, keeping track of everything eventually becomes a task of its own.

AlgoTrack is my solution to that.

It brings coding problems and educational playlists into one workspace, letting you organize your practice around the topics and resources you actually use. Whether you're following Striver's roadmap, working through a backtracking playlist, or building your own problem collection, AlgoTrack adapts to your workflow.

The application runs locally, without requiring an account or relying on a remote database.

## Features

- **Problem Library** - Build your own collection of coding problems, organize them by topic, and track your completion progress.
- **Playlist Imports** - Turn YouTube playlists into coding problem collections or save them as independent learning resources.
- **Study Workspace** - Watch tutorials, access associated coding problems, and work through playlists without constantly switching tabs.
- **Progress Tracking** - Keep track of what you've solved, what you've watched, and where to resume.

## Screenshots

<div align="center">

<img src="docs/screenshots/problems.webp" alt="Problem Library" width="100%">

<sub>Problem Library</sub>

<br><br>

<img src="docs/screenshots/playback.webp" alt="Study Workspace" width="100%">

<sub>Study Workspace</sub>

</div>

## Built With

<div align="center">

![Electron](https://img.shields.io/badge/Electron-47848F?style=for-the-badge&logo=electron&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)

</div>

Built using Electron with React and TypeScript, backed by PostgreSQL. The application uses the YouTube Data API v3 for playlist retrieval and `lite-youtube-embed` for video playback. Interface text uses Geist Sans (SIL Open Font License 1.1), bundled locally for offline use.

## Getting Started

### Prerequisites

- Node.js 22 or a compatible version
- PostgreSQL 13+
- npm
- YouTube Data API v3 key (optional)

### Installation

**1. Clone the repository**

```bash
git clone https://github.com/Garvaansh/AlgoTrack.git
cd AlgoTrack
npm ci
```

**2. Set up the database**

Create a PostgreSQL database using pgAdmin or your preferred PostgreSQL client.

```sql
CREATE DATABASE algotrack;
```

**3. Configure the environment**

```bash
cp .env.example .env
```

Update `.env` with your database credentials:

```env
DB_HOST=localhost
DB_PORT=5432
DB_NAME=algotrack
DB_USER=postgres
DB_PASSWORD=your_password

YOUTUBE_API_KEY=
```

**4. Initialize and launch**

```bash
npm run db:migrate
npm run dev
```

### YouTube Integration

To import playlists, enable the YouTube Data API v3 in the [Google Cloud Console](https://console.cloud.google.com/) and add your API key to `.env`.

An API key is not required for regular problem tracking.

## Building

Build the production app and Windows installer:

```bash
npm run build
npx electron-builder --win nsis --publish never --config.directories.output=dist/installer
```

The installer is written to `dist/installer/algotrack-1.0.1-setup.exe`. Run that file to install AlgoTrack. Close any running AlgoTrack instance first. If Windows blocks the winCodeSign tools, run the installer build from an elevated terminal or enable Developer Mode.

The packaged application requires a running PostgreSQL instance. Place your environment configuration in `%APPDATA%\AlgoTrack\.env`. Embedded playback identifies AlgoTrack with its application ID (`com.algotrack.app`) so YouTube accepts requests from the packaged app.

To initialize the database from a packaged build:

```powershell
& "C:\Path\To\AlgoTrack.exe" --migrate
```

The Windows build is unsigned and may trigger an unknown-publisher warning.

## Development

```bash
npm run dev          # Development
npm run test         # Testing
npm run lint         # Linting
npm run typecheck    # Type checking
npm run build        # Production build
```

Integration tests use a separate PostgreSQL database configured through `TEST_DB_NAME` in `.env`.

## Privacy & Attribution

AlgoTrack stores your practice data locally and does not collect analytics or telemetry.

YouTube integration uses the official YouTube Data API and embedded player. Internet access is required for retrieving playlists and watching videos.

AlgoTrack is an independent project and is not affiliated with YouTube, Google, or LeetCode.

[YouTube Terms of Service](https://www.youtube.com/t/terms) · [Google Privacy Policy](https://policies.google.com/privacy)

## License

Released under the [MIT License](LICENSE).

---

<div align="center">

Made by [Garvaansh](https://github.com/Garvaansh)

</div>
