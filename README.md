# 🐘 Momo Studio

A phone-friendly app for making kids' cartoon pictures and videos with your own ComfyUI running free on Kaggle.

- 📖 **Story mode**: paste a whole story, every paragraph becomes a scene, all scenes run on Kaggle in the background and are joined into one video
- 🖼️ **Pictures** with SDXL
- 🎬 **Video clips** with Wan 2.2 (from a picture or from text)
- 📁 **Gallery** to watch and save to your phone
- Ready-made prompts for the story *Momo Shares the Water*

## Publish on GitHub Pages (one time)

1. This repository: Gowthamgsv32/Video-Generator.
2. Upload **all** the files from this folder, including the `.github` folder, to the `main` branch.
   (Easiest from a computer: on the repository page choose **Add file → Upload files** and drag the folder contents in.)
3. In the repository go to **Settings → Pages → Build and deployment**: Source **Deploy from a branch**, branch **gh-pages**, folder **/ (root)** (usually already set automatically).
4. Open the **Actions** tab and wait for "Deploy to GitHub Pages" to turn green (about 1–2 minutes).
5. Your app is live at **https://gowthamgsv32.github.io/Video-Generator/**.
6. Open it on your phone and choose **Add to Home screen**.

## Every time you want to make videos

1. On Kaggle, open the **Momo Studio** notebook (with `--enable-cors-header`) and click **Run All**.
2. Copy the `https://….trycloudflare.com` link it prints.
3. In the app, go to **Settings**, paste the link and tap **Connect**.
4. Make pictures and videos. Save the ones you like — they are deleted when the Kaggle session ends.

## Run on your computer (optional)

```bash
npm install
npm run dev
```
