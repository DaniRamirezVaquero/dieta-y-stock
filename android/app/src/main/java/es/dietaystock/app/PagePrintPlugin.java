package es.dietaystock.app;

import android.content.Context;
import android.print.PrintAttributes;
import android.print.PrintManager;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Abre el diálogo de impresión de Android con la página que se está viendo: la WebView no implementa window.print().
 * Se imprime con el CSS de impresión de la web; desde el diálogo se elige impresora o «Guardar como PDF».
 * Lo llama src/platform/print.ts.
 */
@CapacitorPlugin(name = "PagePrint")
public class PagePrintPlugin extends Plugin {

    @PluginMethod
    public void print(PluginCall call) {
        String name = call.getString("name", "Dieta y Stock");
        // La WebView y el diálogo solo se tocan desde el hilo principal, con la Activity (no el contexto de la app).
        getActivity().runOnUiThread(() -> {
            try {
                PrintManager manager = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                PrintAttributes attributes = new PrintAttributes.Builder()
                    .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                    .build();
                manager.print(name, getBridge().getWebView().createPrintDocumentAdapter(name), attributes);
                call.resolve();
            } catch (Exception e) {
                call.reject("print_failed", e);
            }
        });
    }
}
