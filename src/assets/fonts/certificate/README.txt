BONAFIDE CERTIFICATE - FONT FILES
==================================

The certificate template is set in Georgia. Georgia is a Microsoft font and cannot be
shipped with the app, so the app uses Gelasio instead. Gelasio is free (SIL Open Font
License) and has the same letter widths as Georgia, so filled-in text lines up with the
printed template.

Until these files are added, the filled-in text uses Times New Roman and the Certificates
page shows a warning.

To install
----------
1. Open  https://fonts.google.com/specimen/Gelasio
2. Click "Download family" (a zip file).
3. From the zip, copy these two TrueType files into THIS folder
   (src/assets/fonts/certificate/):
       Gelasio-Regular.ttf
       Gelasio-Bold.ttf
   If the zip contains them in a "static" folder, copy from there.
4. Restart the server.

Then check: Menu > Certificates should show no warning.
