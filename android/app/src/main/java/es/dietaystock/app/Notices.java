package es.dietaystock.app;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.service.notification.StatusBarNotification;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Pinta los avisos que llegan como datos (buildNativeMessage en supabase/functions/_shared/fcm.ts), con sus botones.
 * Cada aviso se identifica por su tag (id 0): uno nuevo con el mismo tag sustituye al anterior.
 */
final class Notices {

    static final String ACTION_DISMISS = "es.dietaystock.app.NOTICE_DISMISS";
    static final String ACTION_POST = "es.dietaystock.app.NOTICE_POST";
    static final String ACTION_REPOST = "es.dietaystock.app.NOTICE_REPOST";
    static final String EXTRA_DATA = "data";
    static final String EXTRA_URL = "url";
    static final String EXTRA_TOKEN = "token";
    static final String EXTRA_TAG = "tag";
    /** Aviso que se retira al abrir la app desde uno de sus botones. */
    static final String EXTRA_CANCEL_TAG = "cancelTag";

    /** Grupo de todos los avisos: sin cabecera propia, Android pone la suya con un icono genérico. */
    private static final String GROUP = "es.dietaystock.app.NOTICES";
    private static final String SUMMARY_TAG = "taper-grupo";

    private Notices() {}

    static Bundle toBundle(java.util.Map<String, String> data) {
        Bundle bundle = new Bundle();
        for (java.util.Map.Entry<String, String> entry : data.entrySet()) bundle.putString(entry.getKey(), entry.getValue());
        return bundle;
    }

    static void cancel(Context context, String tag) {
        NotificationManagerCompat manager = NotificationManagerCompat.from(context);
        manager.cancel(tag, 0);
        // Sin avisos debajo, la cabecera se quedaría sola.
        if (groupedExcept(context, tag).isEmpty()) manager.cancel(SUMMARY_TAG, 0);
    }

    static void handle(Context context, Bundle data, boolean alert) {
        String tag = data.getString("tag", "aviso");
        if ("1".equals(data.getString("clear"))) {
            cancel(context, tag);
            return;
        }
        long expiresAt = parseLong(data.getString("expiresAt"));
        long left = expiresAt - System.currentTimeMillis();
        // La comida ya pasó: no se enseña (ni se vuelve a poner).
        if (expiresAt > 0 && left <= 0) return;

        boolean ongoing = "1".equals(data.getString("ongoing"));
        String body = data.getString("body", "");
        NotificationCompat.Builder builder = base(context, data.getString("channel", "avisos"), data.getString("color"))
            .setContentTitle(data.getString("title", "Táper"))
            .setContentText(body)
            .setSmallIcon(iconFor(data.getString("kind", "")))
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setContentIntent(open(context, data.getString("url", "/"), tag, null))
            .setOnlyAlertOnce(!alert)
            .setOngoing(ongoing)
            .setAutoCancel(!ongoing);
        if (expiresAt > 0) builder.setTimeoutAfter(left);
        // Desde Android 14 un aviso «ongoing» se puede deslizar: si se quita antes de resolverlo, vuelve sin sonar.
        if (ongoing) builder.setDeleteIntent(broadcast(context, ACTION_REPOST, tag, new Intent().putExtra(EXTRA_DATA, data)));
        addActions(context, builder, data, tag);
        notify(context, tag, builder);
    }

    /** Sustituye el aviso por el resultado de su botón. Sin url: se retira solo a los pocos segundos. */
    static void result(Context context, Bundle data, String text, boolean failed) {
        String tag = data.getString("tag", "aviso");
        NotificationCompat.Builder builder = base(context, data.getString("channel", "avisos"), data.getString("color"))
            .setContentTitle(data.getString("title", "Táper"))
            .setContentText(text)
            .setSmallIcon(iconFor(data.getString("kind", "")))
            .setContentIntent(open(context, data.getString("url", "/"), tag, null))
            .setOnlyAlertOnce(true)
            .setAutoCancel(true);
        if (!failed) builder.setTimeoutAfter(8000);
        notify(context, tag, builder);
    }

    private static NotificationCompat.Builder base(Context context, String channel, String color) {
        ensureChannel(context, channel);
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, channel)
            .setGroup(GROUP)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC);
        try {
            if (color != null) builder.setColor(Color.parseColor(color));
        } catch (IllegalArgumentException ignored) {
            // Sin color de acento.
        }
        return builder;
    }

    // La app crea los canales al arrancar (src/platform/push.ts, CHANNELS); esto solo cubre un aviso que llegue antes.
    private static void ensureChannel(Context context, String id) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager.getNotificationChannel(id) == null) {
            manager.createNotificationChannel(new NotificationChannel(id, "Avisos", NotificationManager.IMPORTANCE_HIGH));
        }
    }

    private static int iconFor(String kind) {
        switch (kind) {
            case "thaw":
                return R.drawable.ic_stat_thaw;
            case "cooking":
            case "thaw_out":
                return R.drawable.ic_stat_cooking;
            case "missing":
            case "missing_today":
            case "missing_meal":
                return R.drawable.ic_stat_missing;
            case "auto_confirmed":
                return R.drawable.ic_stat_auto;
            case "shake":
            case "shake_late":
                return R.drawable.ic_stat_shake;
            case "weigh":
                return R.drawable.ic_stat_weigh;
            case "progress_review":
                return R.drawable.ic_stat_progress;
            default:
                return R.drawable.ic_stat_aviso;
        }
    }

    private static void addActions(Context context, NotificationCompat.Builder builder, Bundle data, String tag) {
        String raw = data.getString("actions");
        if (raw == null) return;
        try {
            JSONArray actions = new JSONArray(raw);
            for (int i = 0; i < Math.min(actions.length(), 2); i++) {
                JSONObject action = actions.getJSONObject(i);
                String id = action.getString("id");
                String title = action.getString("title");
                PendingIntent intent;
                if ("open".equals(id)) {
                    // El fijado no se retira al abrir: lo hace la app cuando de verdad se ha movido.
                    boolean keep = "1".equals(data.getString("ongoing"));
                    intent = open(context, action.getString("url"), tag + i, keep ? null : tag);
                } else if ("post".equals(id)) {
                    Intent extras = new Intent()
                        .putExtra(EXTRA_DATA, data)
                        .putExtra(EXTRA_URL, action.getString("url"))
                        .putExtra(EXTRA_TOKEN, action.getString("token"));
                    intent = broadcast(context, ACTION_POST, tag, extras);
                } else {
                    intent = broadcast(context, ACTION_DISMISS, tag, new Intent().putExtra(EXTRA_TAG, tag));
                }
                builder.addAction(0, title, intent);
            }
        } catch (JSONException ignored) {
            // Sin botones: tocar el aviso sigue abriendo la app.
        }
    }

    // El plugin de push trata como «aviso tocado» un intent con google.message_id (src/platform/pushTap.ts).
    private static PendingIntent open(Context context, String url, String key, String cancelTag) {
        Intent intent = new Intent(context, MainActivity.class)
            .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra("google.message_id", "taper-" + key)
            .putExtra("url", url);
        if (cancelTag != null) intent.putExtra(EXTRA_CANCEL_TAG, cancelTag);
        return PendingIntent.getActivity(
            context,
            (key + url).hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private static PendingIntent broadcast(Context context, String action, String tag, Intent extras) {
        extras.setClass(context, NoticeActionReceiver.class).setAction(action);
        return PendingIntent.getBroadcast(
            context,
            tag.hashCode(),
            extras,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    // Sin permiso de avisos, notify() no hace nada.
    @SuppressLint("MissingPermission")
    private static void notify(Context context, String tag, NotificationCompat.Builder builder) {
        NotificationManagerCompat manager = NotificationManagerCompat.from(context);
        if (!manager.areNotificationsEnabled()) return;
        Notification notification = builder.build();
        manager.notify(tag, 0, notification);
        updateSummary(context, tag, notification.getTimeoutAfter());
    }

    /**
     * Cabecera del grupo con el icono de Táper. Solo hace falta con dos avisos o más, y nunca suena. Si todos los de
     * debajo caducan, caduca con el último: el sistema no la retira sola.
     */
    @SuppressLint("MissingPermission")
    private static void updateSummary(Context context, String tag, long timeout) {
        List<StatusBarNotification> others = groupedExcept(context, tag);
        if (others.isEmpty()) return;
        long now = System.currentTimeMillis();
        long longest = timeout;
        for (StatusBarNotification other : others) {
            long after = other.getNotification().getTimeoutAfter();
            // 0 es «no caduca».
            if (longest == 0 || after == 0) longest = 0;
            else longest = Math.max(longest, other.getPostTime() + after - now);
        }
        ensureChannel(context, "avisos");
        NotificationCompat.Builder summary = new NotificationCompat.Builder(context, "avisos")
            .setSmallIcon(R.drawable.ic_stat_taper)
            .setColor(ContextCompat.getColor(context, R.color.aviso_color))
            .setGroup(GROUP)
            .setGroupSummary(true)
            .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)
            .setOnlyAlertOnce(true);
        if (longest > 0) summary.setTimeoutAfter(longest);
        NotificationManagerCompat.from(context).notify(SUMMARY_TAG, 0, summary.build());
    }

    /** Avisos del grupo que hay en la barra, sin la cabecera ni el del tag dado (puede que aún no figure o siga). */
    private static List<StatusBarNotification> groupedExcept(Context context, String tag) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        List<StatusBarNotification> grouped = new ArrayList<>();
        for (StatusBarNotification active : manager.getActiveNotifications()) {
            Notification notification = active.getNotification();
            boolean summary = (notification.flags & Notification.FLAG_GROUP_SUMMARY) != 0;
            if (!summary && GROUP.equals(notification.getGroup()) && !tag.equals(active.getTag())) grouped.add(active);
        }
        return grouped;
    }

    private static long parseLong(String value) {
        try {
            return value == null ? 0 : Long.parseLong(value);
        } catch (NumberFormatException e) {
            return 0;
        }
    }
}
