package app.cabras;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

public class Main extends Activity {
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        WebView web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setMediaPlaybackRequiresUserGesture(false);
        web.addJavascriptInterface(this, "Movil");
        setContentView(web);
        web.loadUrl("file:///android_asset/cabras.html");
    }
    // Abre el menú de compartir del móvil para mandar la invitación.
    @JavascriptInterface public void compartir(String texto) {
        Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, texto);
        startActivity(Intent.createChooser(i, "Invitar"));
    }
    // «Atrás» deja la app en segundo plano para no cortar la partida.
    @Override public void onBackPressed() { moveTaskToBack(true); }
}
