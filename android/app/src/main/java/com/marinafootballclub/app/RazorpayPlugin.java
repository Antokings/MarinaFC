package com.marinafootballclub.app;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.razorpay.Checkout;
import com.razorpay.PaymentData;
import org.json.JSONObject;

/**
 * Razorpay's native Android checkout. The web checkout cannot hand over to UPI apps (GPay, PhonePe, Paytm...) from inside a
 * WebView; the native SDK can. The web code (src/lib/payments/razorpay.ts) calls open() with the same options and then
 * verifies the payment in the database exactly as on the website.
 */
@CapacitorPlugin(name = "Razorpay")
public class RazorpayPlugin extends Plugin {
    private PluginCall pending;

    @PluginMethod
    public void open(PluginCall call) {
        JSObject options = call.getObject("options");
        if (options == null) { call.reject("No payment options"); return; }
        pending = call;
        getActivity().runOnUiThread(() -> {
            try {
                Checkout checkout = new Checkout();
                checkout.setKeyID(options.getString("key"));
                checkout.open(getActivity(), new JSONObject(options.toString()));
            } catch (Exception e) {
                finish(null, e.getMessage() == null ? "Could not open the payment window" : e.getMessage(), -1);
            }
        });
    }

    void onSuccess(PaymentData data) {
        JSObject r = new JSObject();
        r.put("razorpay_payment_id", data.getPaymentId());
        r.put("razorpay_order_id", data.getOrderId());
        r.put("razorpay_signature", data.getSignature());
        finish(r, null, 0);
    }

    void onError(int code, String description) { finish(null, description, code); }

    private void finish(JSObject ok, String err, int code) {
        PluginCall c = pending; pending = null;
        if (c == null) return;
        if (ok != null) c.resolve(ok);
        else { JSObject d = new JSObject(); d.put("code", code); c.reject(err == null ? "Payment failed" : err, String.valueOf(code), d); }
    }
}
