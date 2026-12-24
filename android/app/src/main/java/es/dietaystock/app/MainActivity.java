package es.dietaystock.app;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Los plugins propios se registran antes de que arranque el puente.
        registerPlugin(PagePrintPlugin.class);
        registerPlugin(NativeNoticesPlugin.class);
        super.onCreate(savedInstanceState);
        cancelTappedNotice(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        cancelTappedNotice(intent);
    }

    // Un botón de aviso que abre la app no lo retira solo.
    private void cancelTappedNotice(Intent intent) {
        String tag = intent == null ? null : intent.getStringExtra(Notices.EXTRA_CANCEL_TAG);
        if (tag != null) Notices.cancel(this, tag);
    }
}
