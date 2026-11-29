# Optional system components

Docker installs these separate system programs from Debian packages. The Node application invokes them through command-line processes. Their source and license notices are included by the packages under `/usr/share/doc/` in the image.

- eSpeak NG, GPL version 3 or later: https://github.com/espeak-ng/espeak-ng/ . Corresponding Debian source packages: https://deb.debian.org/debian/pool/main/e/espeak-ng/ . Used for local synthetic Hindi/English readback, no external API.
- Tesseract OCR, Apache License 2.0: https://github.com/tesseract-ocr/tesseract . Language models: https://github.com/tesseract-ocr/tessdata_fast/ . Used for local photo text extraction.

These notices do not license other people's photographs or uploaded shop data. These component notices do not grant a license for BolKhata's own application code. Preserve package license/source notices when distributing a container.

## Browser distribution

The hosted app ships an unmodified eSpeak NG1.49.1 browser build from https://github.com/pettarin/espeakng.js-cdn commit c023eaca5609b4523613f674d0ee67bd761502f1 . GPLv3 license and corresponding eSpeak NG1.49.1 source archive are available under /licenses/ on the demo; the JavaScript wrapper remains readable and carries its original copyright notice. Upstream build instructions: https://github.com/espeak-ng/espeak-ng/tree/1.49.1/emscripten . No natural human voice or machine-learning service is implied.

Tesseract.js7and its core are Apache2licensed; models come from tessdata_fast. Supabase browser client is MITlicensed. License files are included under public/licenses and vendor/tesseract. Photos are processed in the browser; only the selected reviewed account snapshot is uploaded when confirmed.
