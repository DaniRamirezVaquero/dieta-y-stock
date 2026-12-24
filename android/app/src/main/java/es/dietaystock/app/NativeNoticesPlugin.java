package es.dietaystock.app;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Que exista le dice a la web que este APK pinta los avisos él mismo; además retira el fijado cuando ya se ha resuelto.
 * Lo llama src/platform/nativeNotices.ts.
 */
@CapacitorPlugin(name = "NativeNotices")
public class NativeNoticesPlugin extends Plugin {

    @PluginMethod
    public void cancel(PluginCall call) {
        String tag = call.getString("tag");
        if (tag == null) {
            call.reject("Falta el tag");
            return;
        }
        Notices.cancel(getContext(), tag);
        call.resolve();
    }
}
