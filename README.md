# My Wardrobe

A personal wardrobe site: every piece of clothing with a photo, and outfits built from those pieces, either as collages on a board or as photos with the pieces tagged.

Live site: https://viktoriiacherevko.github.io/wardrobe/

## What is where

| Path | What it holds |
| --- | --- |
| `index.html` | Page markup |
| `css/style.css` | Styles |
| `js/app.js` | The catalogue, the outfit boards and the editors |
| `js/github.js` | Saving edits and photos to this repository through the GitHub API |
| `js/photo.js` | Resizing photos and removing a plain background, in the browser |
| `js/config.js` | Which repository and branches the site uses |
| `data/items.json` | The base catalogue of items |
| `data/looks.json` | The base outfits |
| `img/` | Item photos |
| `cut/` | Cut-out photos used in collages |

There is no build step: the files are served as they are.

## Where edits are kept

The site is published from the `main` branch. Everything changed or added on the site itself is saved to the `edits` branch:

- `edits.json` holds every changed or added outfit and item;
- `uploads/` holds the photos added from the site.

Saving therefore never touches `main`, and GitHub Pages does not rebuild the site after each change. The `edits` branch is never merged into `main`.

## Editing from a device

Anyone with the link can look at the wardrobe. Adding and editing needs an access key, entered once on each device:

1. On GitHub, open <https://github.com/settings/personal-access-tokens/new>.
2. Give the token a name and an expiration date.
3. Repository access: **Only select repositories**, then choose `wardrobe`.
4. Permissions, Repository permissions, **Contents: Read and write**.
5. Generate the token and copy it.
6. On the site, press **Connect GitHub** and paste it.

The key is kept in that browser only and is sent only to GitHub. **Disconnect this device** removes it.

## Publishing

In the repository settings, under Pages, choose **Deploy from a branch**, branch `main`, folder `/ (root)`.

## Running locally

Module scripts need a web server, so open the site through one:

```
python3 -m http.server 8000
```

Then open <http://localhost:8000>. A local copy reads and saves the same edits as the live site.
