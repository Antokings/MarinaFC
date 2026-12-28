package com.marinafootballclub.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import com.razorpay.PaymentData;
import com.razorpay.PaymentResultWithDataListener;

public class MainActivity extends BridgeActivity implements PaymentResultWithDataListener {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(RazorpayPlugin.class);
        super.onCreate(savedInstanceState);
    }

    private RazorpayPlugin razorpay() {
        return (RazorpayPlugin) getBridge().getPlugin("Razorpay").getInstance();
    }

    @Override
    public void onPaymentSuccess(String paymentId, PaymentData data) { razorpay().onSuccess(data); }

    @Override
    public void onPaymentError(int code, String description, PaymentData data) { razorpay().onError(code, description); }
}
