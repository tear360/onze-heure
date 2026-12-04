package com.onzeheure.app;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Typeface;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONObject;

/**
 * Connexion native : identifiant, mot de passe, code à deux facteurs, puis
 * ouverture de l'interface Java (aucune WebView).
 */
public class LoginActivity extends Activity {

    private EditText username;
    private EditText password;
    private EditText code;
    private EditText server;
    private LinearLayout codeBox;
    private TextView error;
    private TextView submit;
    private boolean busy;
    private boolean totpStep;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Api.init(this);

        Window window = getWindow();
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        window.setStatusBarColor(Ui.BG);
        window.setNavigationBarColor(Ui.BG);
        if (Build.VERSION.SDK_INT >= 23) window.getDecorView().setSystemUiVisibility(0);

        if (Api.hasSession()) {
            openMain();
            return;
        }

        setContentView(build());
    }

    private View build() {
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(Ui.BG);
        scroll.setFillViewport(true);

        LinearLayout page = Ui.vertical(this);
        page.setGravity(Gravity.CENTER_HORIZONTAL);
        page.setPadding(Ui.dp(this, 22), Ui.dp(this, 60), Ui.dp(this, 22), Ui.dp(this, 40));
        scroll.addView(page);

        TextView glyph = Ui.text(this, "11", 40, Ui.ACCENT, true);
        glyph.setGravity(Gravity.CENTER);
        glyph.setBackground(Ui.shape(Ui.SURFACE, 20, this));
        page.addView(glyph, new LinearLayout.LayoutParams(Ui.dp(this, 76), Ui.dp(this, 76)));

        TextView title = Ui.text(this, "Onze Heure", 27, Ui.TEXT, true);
        title.setTypeface(Typeface.create("sans-serif", Typeface.BOLD));
        title.setLetterSpacing(-0.04f);
        title.setGravity(Gravity.CENTER);
        title.setPadding(0, Ui.dp(this, 18), 0, 0);
        page.addView(title);

        TextView tagline = Ui.text(this, "Il est toujours onze heure quelque part.", 13, Ui.MUTED, false);
        tagline.setGravity(Gravity.CENTER);
        tagline.setPadding(0, Ui.dp(this, 4), 0, Ui.dp(this, 26));
        page.addView(tagline);

        username = field("Identifiant");
        username.setInputType(InputType.TYPE_CLASS_TEXT);
        username.setTypeface(android.graphics.Typeface.create("sans-serif", android.graphics.Typeface.NORMAL));
        page.addView(username);
        page.addView(Ui.spacer(this, 10));

        password = Ui.password(this, "Mot de passe");
        password.setOnEditorActionListener(new TextView.OnEditorActionListener() {
            @Override
            public boolean onEditorAction(TextView v, int actionId, android.view.KeyEvent event) {
                boolean enter = event != null && event.getKeyCode() == android.view.KeyEvent.KEYCODE_ENTER;
                if (enter || actionId == android.view.inputmethod.EditorInfo.IME_ACTION_DONE) {
                    signIn();
                    return true;
                }
                return false;
            }
        });
        page.addView(password);
        page.addView(Ui.spacer(this, 10));

        codeBox = Ui.vertical(this);
        code = Ui.edit(this, "Code à 6 chiffres");
        code.setInputType(InputType.TYPE_CLASS_NUMBER);
        code.setTypeface(android.graphics.Typeface.create("sans-serif", android.graphics.Typeface.NORMAL));
        code.setOnEditorActionListener(new TextView.OnEditorActionListener() {
            @Override
            public boolean onEditorAction(TextView v, int actionId, android.view.KeyEvent event) {
                boolean enter = event != null && event.getKeyCode() == android.view.KeyEvent.KEYCODE_ENTER;
                if (enter || actionId == android.view.inputmethod.EditorInfo.IME_ACTION_DONE) {
                    signIn();
                    return true;
                }
                return false;
            }
        });
        codeBox.addView(code);
        codeBox.setVisibility(View.GONE);
        page.addView(codeBox);

        error = Ui.text(this, "", 12.5f, 0xFFFF8B96, false);
        error.setVisibility(View.GONE);
        error.setPadding(0, Ui.dp(this, 12), 0, 0);
        page.addView(error);

        submit = Ui.primaryButton(this, "Se connecter", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                signIn();
            }
        });
        LinearLayout.LayoutParams submitParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        submitParams.topMargin = Ui.dp(this, 18);
        page.addView(submit, submitParams);

        server = Ui.edit(this, "Serveur (https://music.chorizo.dpdns.org)");
        server.setText(Api.base());
        server.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        server.setPadding(Ui.dp(this, 12), Ui.dp(this, 10), Ui.dp(this, 12), Ui.dp(this, 10));
        LinearLayout.LayoutParams serverParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        serverParams.topMargin = Ui.dp(this, 22);
        page.addView(server, serverParams);

        TextView hint = Ui.text(this,
                "Les comptes sont créés par l’administrateur. Le serveur n’est utile que si tu héberges ta propre instance.",
                11, Ui.FAINT, false);
        hint.setGravity(Gravity.CENTER);
        hint.setPadding(0, Ui.dp(this, 10), 0, 0);
        page.addView(hint);

        return scroll;
    }

    private EditText field(String hint) {
        EditText input = Ui.edit(this, hint);
        input.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        return input;
    }

    private void signIn() {
        if (busy) return;
        final String user = Ui.textOf(username);
        final String pass = password.getText() == null ? "" : password.getText().toString();
        final String otp = code.getText() == null ? "" : code.getText().toString().trim();
        final String url = Ui.textOf(server);

        if (user.isEmpty() || pass.isEmpty()) {
            showError("Renseigne ton identifiant et ton mot de passe.");
            return;
        }
        if (totpStep && otp.isEmpty()) {
            showError("Saisis le code à 6 chiffres de ton application d’authentification.");
            return;
        }
        if (!url.isEmpty()) {
            String normalized = url.replaceAll("/+$", "");
            if (!normalized.startsWith("http://") && !normalized.startsWith("https://")) {
                showError("L’adresse du serveur doit commencer par http:// ou https://.");
                return;
            }
            Api.setBase(normalized);
        }

        setBusy(true);
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    final JSONObject response = Api.login(user, pass, totpStep ? otp : null);
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            setBusy(false);
                            if (response.optBoolean("totpRequired", false)) {
                                totpStep = true;
                                codeBox.setVisibility(View.VISIBLE);
                                code.requestFocus();
                                showError("Ce compte est protégé : saisis le code à deux facteurs.");
                                return;
                            }
                            openMain();
                        }
                    });
                } catch (final Api.Failure failure) {
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            setBusy(false);
                            showError(failure.getMessage());
                        }
                    });
                } catch (final Exception network) {
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            setBusy(false);
                            showError("Serveur injoignable. Vérifie l’adresse et ta connexion.");
                        }
                    });
                }
            }
        }).start();
    }

    private void setBusy(boolean value) {
        busy = value;
        submit.setEnabled(!value);
        submit.setAlpha(value ? 0.6f : 1f);
        submit.setText(value ? "Connexion…" : "Se connecter");
    }

    private void showError(String message) {
        error.setText(message);
        error.setVisibility(View.VISIBLE);
    }

    private void openMain() {
        startActivity(new Intent(this, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK));
        finish();
    }

    @Override
    public void onBackPressed() {
        if (totpStep) {
            totpStep = false;
            codeBox.setVisibility(View.GONE);
            error.setVisibility(View.GONE);
            return;
        }
        super.onBackPressed();
    }
}
