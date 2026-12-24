package es.dietaystock.app;

import androidx.annotation.NonNull;
import com.capacitorjs.plugins.pushnotifications.MessagingService;
import com.google.firebase.messaging.RemoteMessage;

/**
 * Sustituye al servicio del plugin de push (ver AndroidManifest.xml): pinta los avisos que llegan solo como datos
 * (v=2) y deja el resto (token, avisos clásicos) como estaba.
 */
public class TaperMessagingService extends MessagingService {

    @Override
    public void onMessageReceived(@NonNull RemoteMessage message) {
        if ("2".equals(message.getData().get("v"))) Notices.handle(this, Notices.toBundle(message.getData()), true);
        super.onMessageReceived(message);
    }
}
