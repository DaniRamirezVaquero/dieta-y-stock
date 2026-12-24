package es.dietaystock.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONException;
import org.json.JSONObject;

/** Los botones que no abren la app: «Está bien», «Tomado», y el aviso fijado que se ha deslizado. */
public class NoticeActionReceiver extends BroadcastReceiver {

    private static final int TIMEOUT_MS = 8000;

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        if (Notices.ACTION_DISMISS.equals(action)) {
            Notices.cancel(context, intent.getStringExtra(Notices.EXTRA_TAG));
            return;
        }
        Bundle data = intent.getBundleExtra(Notices.EXTRA_DATA);
        if (data == null) return;
        if (Notices.ACTION_REPOST.equals(action)) {
            Notices.handle(context, data, false);
            return;
        }
        if (!Notices.ACTION_POST.equals(action)) return;

        String url = intent.getStringExtra(Notices.EXTRA_URL);
        String token = intent.getStringExtra(Notices.EXTRA_TOKEN);
        Context app = context.getApplicationContext();
        PendingResult pending = goAsync();
        new Thread(() -> {
            try {
                String result = post(url, token);
                String text = "already".equals(result) ? "Ya constaba como tomado." : "Batido apuntado.";
                Notices.result(app, data, text, false);
            } catch (IOException | JSONException | SecurityException e) {
                // El aviso se queda: al tocarlo se abre la app donde marcarlo a mano.
                Notices.result(app, data, "No se ha podido apuntar. Toca para hacerlo en la app.", true);
            } finally {
                pending.finish();
            }
        }).start();
    }

    private static String post(String address, String token) throws IOException, JSONException {
        URL url = new URL(address);
        if (!"https".equals(url.getProtocol())) throw new IOException("sin https");
        HttpURLConnection connection = (HttpURLConnection) url.openConnection();
        try {
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(TIMEOUT_MS);
            connection.setReadTimeout(TIMEOUT_MS);
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json");
            byte[] body = new JSONObject().put("token", token).toString().getBytes(StandardCharsets.UTF_8);
            try (OutputStream out = connection.getOutputStream()) {
                out.write(body);
            }
            if (connection.getResponseCode() != 200) throw new IOException("respuesta " + connection.getResponseCode());
            StringBuilder response = new StringBuilder();
            try (
                BufferedReader reader = new BufferedReader(
                    new InputStreamReader(connection.getInputStream(), StandardCharsets.UTF_8)
                )
            ) {
                for (String line = reader.readLine(); line != null; line = reader.readLine()) response.append(line);
            }
            return new JSONObject(response.toString()).optString("result");
        } finally {
            connection.disconnect();
        }
    }
}
