package com.onzeheure.app;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.util.Base64;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONObject;

/** Paramètres du compte : profil, sécurité, mises à jour. */
final class SettingsScreen implements MainActivity.Screen {

    private final MainActivity host;
    private LinearLayout page;
    private JSONObject user;
    private String error;

    SettingsScreen(MainActivity host) {
        this.host = host;
    }

    @Override
    public String title() {
        return "Paramètres";
    }

    @Override
    public View create() {
        ScrollView scroll = new ScrollView(host);
        scroll.setClipToPadding(false);
        page = Ui.vertical(host);
        page.setPadding(Ui.dp(host, 16), Ui.dp(host, 12), Ui.dp(host, 16), Ui.dp(host, 32));
        scroll.addView(page);
        page.addView(Ui.loading(host, "Chargement du compte…"));
        load();
        return scroll;
    }

    private void load() {
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    JSONObject response = Api.me();
                    user = response.optJSONObject("user");
                } catch (Exception failure) {
                    error = failure.getMessage();
                }
                host.runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        render();
                    }
                });
            }
        }, "settings-load").start();
    }

    private void render() {
        if (page == null) return;
        page.removeAllViews();
        page.addView(Ui.title(host, "Paramètres"));
        page.addView(Ui.spacer(host, 16));

        if (user == null) {
            page.addView(Ui.empty(host, R.drawable.ic_alert, "Compte indisponible",
                    error == null ? "Réessaie dans un instant." : error));
            return;
        }

        page.addView(profileSection());
        page.addView(Ui.spacer(host, 14));
        page.addView(securitySection());
        page.addView(Ui.spacer(host, 14));
        if ("admin".equals(user.optString("role"))) {
            page.addView(adminSection());
            page.addView(Ui.spacer(host, 14));
        }
        page.addView(appSection());
    }

    private LinearLayout panel(String titleValue) {
        LinearLayout panel = Ui.vertical(host);
        panel.setBackground(Ui.shape(Ui.SURFACE, 14, host));
        panel.setPadding(Ui.dp(host, 16), Ui.dp(host, 16), Ui.dp(host, 16), Ui.dp(host, 16));
        panel.addView(Ui.text(host, titleValue, 15, Ui.TEXT, true));
        panel.addView(Ui.spacer(host, 12));
        return panel;
    }

    private View infoRow(String label, String value) {
        LinearLayout row = Ui.horizontal(host);
        row.setPadding(0, Ui.dp(host, 5), 0, Ui.dp(host, 5));
        TextView caption = Ui.text(host, label, 12.5f, Ui.MUTED, false);
        row.addView(caption, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView val = Ui.text(host, value, 12.5f, Ui.TEXT, false);
        val.setGravity(Gravity.END);
        row.addView(val);
        return row;
    }

    private View profileSection() {
        final LinearLayout panel = panel("Profil");
        final EditText name = Ui.edit(host, "Nom affiché");
        name.setText(user.optString("name"));
        panel.addView(name);
        panel.addView(Ui.spacer(host, 10));

        TextView save = Ui.secondaryButton(host, "Enregistrer le nom", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                final String value = Ui.textOf(name);
                if (value.isEmpty()) {
                    Ui.toast(host, "Le nom ne peut pas être vide");
                    return;
                }
                new Thread(new Runnable() {
                    @Override
                    public void run() {
                        String message = null;
                        try {
                            Api.updateName(value);
                        } catch (Exception failure) {
                            message = failure.getMessage();
                        }
                        final String errorMessage = message;
                        host.runOnUiThread(new Runnable() {
                            @Override
                            public void run() {
                                if (errorMessage != null) Ui.toast(host, errorMessage);
                                else {
                                    Ui.toast(host, "Nom mis à jour");
                                    host.refreshAccount();
                                    host.refresh();
                                }
                            }
                        });
                    }
                }, "settings-name").start();
            }
        });
        panel.addView(save);
        panel.addView(Ui.spacer(host, 14));

        panel.addView(infoRow("Identifiant", "@" + user.optString("username")));
        panel.addView(infoRow("Rôle", "admin".equals(user.optString("role")) ? "Administrateur" : "Utilisateur"));
        panel.addView(infoRow("Compte créé", dateLabel(user.optLong("createdAt"))));
        panel.addView(infoRow("Dernière connexion", dateLabel(user.optLong("lastLoginAt"))));
        return panel;
    }

    private View securitySection() {
        final LinearLayout panel = panel("Mot de passe");
        final EditText current = Ui.password(host, "Mot de passe actuel");
        final EditText next = Ui.password(host, "Nouveau mot de passe");
        final EditText confirm = Ui.password(host, "Confirmer le nouveau mot de passe");
        panel.addView(current);
        panel.addView(Ui.spacer(host, 8));
        panel.addView(next);
        panel.addView(Ui.spacer(host, 8));
        panel.addView(confirm);
        panel.addView(Ui.spacer(host, 10));

        TextView save = Ui.secondaryButton(host, "Modifier le mot de passe", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                final String oldValue = Ui.textOf(current);
                final String newValue = Ui.textOf(next);
                if (newValue.length() < 8) {
                    Ui.toast(host, "8 caractères minimum");
                    return;
                }
                if (!newValue.equals(Ui.textOf(confirm))) {
                    Ui.toast(host, "Les deux mots de passe ne correspondent pas");
                    return;
                }
                new Thread(new Runnable() {
                    @Override
                    public void run() {
                        String message = null;
                        try {
                            Api.changePassword(oldValue, newValue);
                        } catch (Exception failure) {
                            message = failure.getMessage();
                        }
                        final String errorMessage = message;
                        host.runOnUiThread(new Runnable() {
                            @Override
                            public void run() {
                                if (errorMessage != null) {
                                    Ui.toast(host, errorMessage);
                                } else {
                                    Ui.toast(host, "Mot de passe mis à jour");
                                    current.setText("");
                                    next.setText("");
                                    confirm.setText("");
                                }
                            }
                        });
                    }
                }, "settings-password").start();
            }
        });
        panel.addView(save);

        panel.addView(Ui.spacer(host, 18));
        panel.addView(Ui.divider(host));
        panel.addView(Ui.spacer(host, 14));

        boolean enabled = user.optBoolean("totpEnabled");
        LinearLayout twoFa = Ui.horizontal(host);
        LinearLayout texts = Ui.vertical(host);
        texts.addView(Ui.text(host, "Double authentification", 14, Ui.TEXT, true));
        texts.addView(Ui.text(host, enabled
                ? "Un code à 6 chiffres est demandé à chaque connexion."
                : "Ajoute une seconde vérification avec une application TOTP.",
                11.5f, Ui.MUTED, false));
        twoFa.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        twoFa.addView(Ui.badge(host, enabled ? "Activée" : "Désactivée",
                enabled ? Ui.OK : Ui.MUTED, enabled ? 0x1F3DD68C : Ui.RAISED));
        panel.addView(twoFa);
        panel.addView(Ui.spacer(host, 10));

        TextView toggle = Ui.secondaryButton(host, enabled ? "Désactiver" : "Configurer",
                new View.OnClickListener() {
                    @Override
                    public void onClick(View v) {
                        if (user.optBoolean("totpEnabled")) disableTotp();
                        else enableTotp();
                    }
                });
        panel.addView(toggle);
        return panel;
    }

    private void enableTotp() {
        Dialogs.prompt(host, "Activer la double authentification", "Confirme ton mot de passe",
                null, true, new Dialogs.OnText() {
                    @Override
                    public void onText(final String password) {
                        new Thread(new Runnable() {
                            @Override
                            public void run() {
                                JSONObject data = null;
                                String message = null;
                                try {
                                    data = Api.startTotp(password);
                                } catch (Exception failure) {
                                    message = failure.getMessage();
                                }
                                final JSONObject result = data;
                                final String errorMessage = message;
                                host.runOnUiThread(new Runnable() {
                                    @Override
                                    public void run() {
                                        if (result == null) Ui.toast(host, errorMessage == null
                                                ? "Impossible de démarrer la configuration" : errorMessage);
                                        else showTotpSetup(result);
                                    }
                                });
                            }
                        }, "settings-totp-start").start();
                    }
                });
    }

    private void showTotpSetup(final JSONObject data) {
        LinearLayout card = Dialogs.card(host);
        card.addView(Ui.text(host, "Scanner le QR code", 16, Ui.TEXT, true));
        card.addView(Ui.spacer(host, 6));
        card.addView(Ui.text(host, "Scanne ce code avec ton application d’authentification, "
                + "ou saisis la clé manuellement.", 12.5f, Ui.MUTED, false));
        card.addView(Ui.spacer(host, 12));

        String qr = data.optString("qr", "");
        if (qr.startsWith("data:image")) {
            int comma = qr.indexOf(',');
            try {
                byte[] bytes = Base64.decode(qr.substring(comma + 1), Base64.DEFAULT);
                Bitmap bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
                if (bitmap != null) {
                    ImageView image = new ImageView(host);
                    image.setImageBitmap(bitmap);
                    image.setBackgroundColor(Color.WHITE);
                    int size = Ui.dp(host, 190);
                    image.setPadding(Ui.dp(host, 8), Ui.dp(host, 8), Ui.dp(host, 8), Ui.dp(host, 8));
                    LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(size, size);
                    params.gravity = Gravity.CENTER_HORIZONTAL;
                    card.addView(image, params);
                }
            } catch (Exception ignored) {
                // QR illisible : la clé manuelle reste disponible
            }
        }

        card.addView(Ui.spacer(host, 10));
        TextView secret = Ui.text(host, data.optString("secret"), 13, Ui.ACCENT, true);
        secret.setTextIsSelectable(true);
        secret.setGravity(Gravity.CENTER_HORIZONTAL);
        card.addView(secret);
        card.addView(Ui.spacer(host, 12));

        final EditText code = Ui.edit(host, "Code à 6 chiffres");
        code.setInputType(android.text.InputType.TYPE_CLASS_NUMBER);
        card.addView(code);

        final android.app.Dialog dialog = Dialogs.base(host, card);
        LinearLayout row = Ui.horizontal(host);
        row.setGravity(Gravity.END);
        row.setPadding(0, Ui.dp(host, 12), 0, 0);
        row.addView(Ui.ghostButton(host, "Annuler", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                dialog.dismiss();
            }
        }));
        TextView activate = Ui.primaryButton(host, "Activer", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                final String value = Ui.textOf(code);
                dialog.dismiss();
                new Thread(new Runnable() {
                    @Override
                    public void run() {
                        String success = null;
                        String failureMessage = null;
                        try {
                            Api.enableTotp(value);
                            success = "Double authentification activée";
                        } catch (Exception failure) {
                            failureMessage = failure.getMessage();
                        }
                        final String message = success;
                        final String errorMessage = failureMessage;
                        host.runOnUiThread(new Runnable() {
                            @Override
                            public void run() {
                                Ui.toast(host, message != null ? message : errorMessage);
                                host.refresh();
                            }
                        });
                    }
                }, "settings-totp-enable").start();
            }
        });
        LinearLayout.LayoutParams activateParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        activateParams.leftMargin = Ui.dp(host, 8);
        row.addView(activate, activateParams);
        card.addView(row);
        dialog.show();
    }

    private void disableTotp() {
        Dialogs.prompt(host, "Désactiver la double authentification", "Confirme ton mot de passe",
                null, true, new Dialogs.OnText() {
                    @Override
                    public void onText(final String password) {
                        new Thread(new Runnable() {
                            @Override
                            public void run() {
                                String message = null;
                                String failureMessage = null;
                                try {
                                    Api.disableTotp(password);
                                    message = "Double authentification désactivée";
                                } catch (Exception failure) {
                                    failureMessage = failure.getMessage();
                                }
                                final String success = message;
                                final String errorMessage = failureMessage;
                                host.runOnUiThread(new Runnable() {
                                    @Override
                                    public void run() {
                                        Ui.toast(host, success != null ? success : errorMessage);
                                        host.refresh();
                                    }
                                });
                            }
                        }, "settings-totp-disable").start();
                    }
                });
    }

    private View adminSection() {
        final LinearLayout panel = panel("Comptes");
        panel.addView(Ui.text(host, "Crée, suspends ou supprime les accès au service.",
                12.5f, Ui.MUTED, false));
        panel.addView(Ui.spacer(host, 10));
        panel.addView(Ui.secondaryButton(host, "Gérer les comptes", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                host.openAdmin();
            }
        }));
        return panel;
    }

    private View appSection() {
        LinearLayout panel = panel("Application");
        panel.addView(infoRow("Version", BuildInfo.VERSION_NAME));
        panel.addView(Ui.spacer(host, 10));
        panel.addView(Ui.secondaryButton(host, "Vérifier les mises à jour", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                host.checkForUpdates();
            }
        }));
        panel.addView(Ui.spacer(host, 10));
        panel.addView(Ui.ghostButton(host, "Se déconnecter", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                host.confirmLogout();
            }
        }));
        return panel;
    }

    private String dateLabel(long timestamp) {
        if (timestamp <= 0) return "—";
        java.text.SimpleDateFormat format = new java.text.SimpleDateFormat("d MMM yyyy", java.util.Locale.FRANCE);
        return format.format(new java.util.Date(timestamp));
    }
}
