Engines used to read files on this device. None of them was changed.

pdf/      Parts of PDF.js (pdfjs-dist, the version in package.json): decoders for fax, JBIG2 and JPEG 2000 pictures and for
          colours (wasm), character maps (cmaps), standard fonts and a colour profile. Without them many scanned books show
          white pages. Copy them again when PDF.js is updated; a test compares them. PDF.js: Apache License 2.0. The licences
          of the decoders, maps and fonts are in the same folders. The JavaScript engine for scripts in PDFs is left out.
ocr/      Tesseract, through tesseract.js, with English training data. Reads scans. Apache License 2.0.
archive/  libarchive, through libarchive.js. Opens RAR, 7z and similar folders. libarchive.js: MIT; libarchive: BSD.
libheif   libheif, through libheif-js (npm, bundled with the app's code). Opens HEIC photos. GNU LGPL 3.0.
          Source: https://github.com/catdad-experiments/libheif-js and https://github.com/strukturag/libheif

The licence texts are in the licences folder.
