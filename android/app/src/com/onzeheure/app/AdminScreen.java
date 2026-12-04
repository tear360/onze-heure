package com.onzeheure.app;

import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/** Gestion des comptes réservée à l'administrateur. */
final class AdminScreen implements MainActivity.Screen {

    private final MainActivity host;
    private LinearLayout list;
    private String error;

    AdminScreen(MainActivity host) {
        this.host = host;
    }

    @Override
    public String title() {
        return "Comptes";
    }

    @Override
    public View create() {
        ScrollView scroll = new ScrollView(host);
        scroll.setClipToPadding(false);
        LinearLayout page = Ui.vertical(host);
        page.setPadding(Ui.dp(host, 16), Ui.dp(host, 12), Ui.dp(host, 16), Ui.dp(host, 28));
        scroll.addView(page);

        page.addView(Ui.title(host, "Comptes"));
        page.addView(Ui.spacer(host, 4));
        page.addView(Ui.text(host, "Crée des accès, suspends-les temporairement ou définitivement.",
                12.5f, Ui.MUTED, false));
        page.addView(Ui.spacer(host, 14));
        page.addView(Ui.primaryButton(host, "Nouveau compte", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                createAccount();
            }
        }));
        page.addView(Ui.spacer(host, 16));

        list = Ui.vertical(host);
        page.addView(list);
        list.addView(Ui.loading(host, "Chargement des comptes…"));
        load();
        return scroll;
    }

    private void load() {
        new Thread(new Runnable() {
            @Override
            public void run() {
                JSONArray users = null;
                String message = null;
                try {
                    users = Api.adminUsers();
                } catch (Exception failure) {
                    message = failure.getMessage();
                }
                final JSONArray result = users;
                final String errorMessage = message;
                host.runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        error = errorMessage;
                        render(result);
                    }
                });
            }
        }, "admin-users").start();
    }

    private void render(JSONArray users) {
        if (list == null) return;
        list.removeAllViews();
        if (users == null) {
            list.addView(Ui.empty(host, R.drawable.ic_alert, "Comptes indisponibles",
                    error == null ? "Réessaie dans un instant." : error));
            return;
        }
        for (int i = 0; i < users.length(); i++) {
            JSONObject user = users.optJSONObject(i);
            if (user == null) continue;
            list.addView(userRow(user));
        }
    }

    private View userRow(final JSONObject user) {
        LinearLayout row = Ui.horizontal(host);
        row.setBackground(Ui.shape(Ui.SURFACE, 12, host));
        row.setPadding(Ui.dp(host, 12), Ui.dp(host, 10), Ui.dp(host, 8), Ui.dp(host, 10));

        View avatar = Ui.art(host, null, user.optString("name", user.optString("username")), 40, 20);
        row.addView(avatar, new LinearLayout.LayoutParams(Ui.dp(host, 40), Ui.dp(host, 40)));

        LinearLayout texts = Ui.vertical(host);
        texts.setPadding(Ui.dp(host, 12), 0, Ui.dp(host, 8), 0);
        TextView name = Ui.text(host, user.optString("name"), 14, Ui.TEXT, true);
        name.setSingleLine(true);
        texts.addView(name);
        texts.addView(Ui.text(host, "@" + user.optString("username"), 11.5f, Ui.MUTED, false));

        LinearLayout badges = Ui.horizontal(host);
        badges.setPadding(0, Ui.dp(host, 4), 0, 0);
        if ("admin".equals(user.optString("role"))) {
            badges.addView(Ui.badge(host, "Admin", Ui.ACCENT, Ui.ACCENT_SOFT));
            badges.addView(Ui.spacer(host, 0));
        }
        badges.addView(statusBadge(user));
        texts.addView(badges);
        row.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        row.addView(Ui.iconButton(host, R.drawable.ic_more, Ui.FAINT, 18, new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                userMenu(user);
            }
        }));
        return row;
    }

    private View statusBadge(JSONObject user) {
        String status = user.optString("status", "active");
        if ("banned".equals(status)) return Ui.badge(host, "Désactivé", Ui.DANGER, 0x1FE5484D);
        if ("suspended".equals(status)) {
            long until = user.optLong("suspendedUntil");
            String label = until > 0 ? "Suspendu · " + shortDate(until) : "Suspendu";
            return Ui.badge(host, label, Ui.WARN, 0x1FF5A524);
        }
        return Ui.badge(host, "Actif", Ui.OK, 0x1F3DD68C);
    }

    private String shortDate(long timestamp) {
        return new SimpleDateFormat("d MMM", Locale.FRANCE).format(new Date(timestamp));
    }

    private void userMenu(final JSONObject user) {
        List<Dialogs.Item> items = new ArrayList<Dialogs.Item>();
        final String id = user.optString("id");
        final String name = user.optString("name");
        String status = user.optString("status", "active");

        if ("active".equals(status)) {
            items.add(new Dialogs.Item(R.drawable.ic_lock, "Suspendre 1 heure", false, new Runnable() {
                @Override
                public void run() {
                    suspend(id, name, 3600000L);
                }
            }));
            items.add(new Dialogs.Item(R.drawable.ic_lock, "Suspendre 7 jours", false, new Runnable() {
                @Override
                public void run() {
                    suspend(id, name, 7 * 86400000L);
                }
            }));
            items.add(new Dialogs.Item(R.drawable.ic_lock, "Suspendre jusqu’à réactivation", false, new Runnable() {
                @Override
                public void run() {
                    suspend(id, name, 0L);
                }
            }));
            items.add(new Dialogs.Item(R.drawable.ic_close, "Désactiver définitivement", true, new Runnable() {
                @Override
                public void run() {
                    patch(id, "banned", null, "Compte désactivé");
                }
            }));
        } else {
            items.add(new Dialogs.Item(R.drawable.ic_check, "Réactiver le compte", false, new Runnable() {
                @Override
                public void run() {
                    patch(id, "active", null, "Compte réactivé");
                }
            }));
        }

        items.add(new Dialogs.Item(R.drawable.ic_key, "Réinitialiser le mot de passe", false, new Runnable() {
            @Override
            public void run() {
                Dialogs.prompt(host, "Nouveau mot de passe pour " + name, "8 caractères minimum",
                        null, false, new Dialogs.OnText() {
                            @Override
                            public void onText(final String password) {
                                runAdmin(new Runnable() {
                                    @Override
                                    public void run() {
                                        try {
                                            Api.adminPassword(id, password);
                                            host.runOnUiThread(new Runnable() {
                                                @Override
                                                public void run() {
                                                    Ui.toast(host, "Mot de passe réinitialisé");
                                                }
                                            });
                                        } catch (Exception failure) {
                                            toastError(failure);
                                        }
                                    }
                                });
                            }
                        });
            }
        }));
        items.add(new Dialogs.Item(R.drawable.ic_trash, "Supprimer le compte", true, new Runnable() {
            @Override
            public void run() {
                Dialogs.confirm(host, "Supprimer « " + name + " » ?",
                        "Cette action est définitive : le compte et ses sessions seront supprimés.",
                        "Supprimer", true, new Runnable() {
                            @Override
                            public void run() {
                                runAdmin(new Runnable() {
                                    @Override
                                    public void run() {
                                        try {
                                            Api.adminDelete(id);
                                            host.runOnUiThread(new Runnable() {
                                                @Override
                                                public void run() {
                                                    Ui.toast(host, "Compte supprimé");
                                                    load();
                                                }
                                            });
                                        } catch (Exception failure) {
                                            toastError(failure);
                                        }
                                    }
                                });
                            }
                        });
            }
        }));

        Dialogs.menu(host, name, items);
    }

    private void suspend(final String id, String name, final long durationMs) {
        patch(id, "suspended", durationMs > 0 ? Long.valueOf(System.currentTimeMillis() + durationMs) : null,
                "Compte suspendu");
    }

    private void patch(final String id, final String status, final Long until, final String successMessage) {
        runAdmin(new Runnable() {
            @Override
            public void run() {
                try {
                    JSONObject body = new JSONObject();
                    body.put("status", status);
                    if ("suspended".equals(status)) {
                        body.put("suspendedUntil", until == null ? JSONObject.NULL : until);
                    }
                    Api.adminUpdate(id, body);
                    host.runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            Ui.toast(host, successMessage);
                            load();
                        }
                    });
                } catch (Exception failure) {
                    toastError(failure);
                }
            }
        });
    }

    private void runAdmin(Runnable task) {
        new Thread(task, "admin-action").start();
    }

    private void toastError(Exception failure) {
        final String message = failure.getMessage() == null ? "Action impossible" : failure.getMessage();
        host.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                Ui.toast(host, message);
            }
        });
    }

    private void createAccount() {
        LinearLayout card = Dialogs.card(host);
        card.addView(Ui.text(host, "Nouveau compte", 16, Ui.TEXT, true));
        card.addView(Ui.spacer(host, 12));

        final EditText name = Ui.edit(host, "Nom affiché");
        final EditText username = Ui.edit(host, "Identifiant");
        username.setInputType(android.text.InputType.TYPE_CLASS_TEXT);
        final EditText password = Ui.edit(host, "Mot de passe (8 caractères minimum)");
        final CheckBox admin = new CheckBox(host);
        admin.setText("Administrateur");
        admin.setTextColor(Ui.MUTED);
        admin.setButtonTintList(android.content.res.ColorStateList.valueOf(Ui.ACCENT));

        card.addView(name);
        card.addView(Ui.spacer(host, 8));
        card.addView(username);
        card.addView(Ui.spacer(host, 8));
        card.addView(password);
        card.addView(Ui.spacer(host, 8));
        card.addView(admin);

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
        TextView create = Ui.primaryButton(host, "Créer", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                final String nameValue = Ui.textOf(name);
                final String userValue = Ui.textOf(username);
                final String passwordValue = Ui.textOf(password);
                final String role = admin.isChecked() ? "admin" : "user";
                if (nameValue.isEmpty() || userValue.isEmpty() || passwordValue.length() < 8) {
                    Ui.toast(host, "Nom, identifiant et mot de passe (8 caractères) requis");
                    return;
                }
                dialog.dismiss();
                runAdmin(new Runnable() {
                    @Override
                    public void run() {
                        try {
                            Api.adminCreate(nameValue, userValue, passwordValue, role);
                            host.runOnUiThread(new Runnable() {
                                @Override
                                public void run() {
                                    Ui.toast(host, "Compte créé");
                                    load();
                                }
                            });
                        } catch (Exception failure) {
                            toastError(failure);
                        }
                    }
                });
            }
        });
        LinearLayout.LayoutParams createParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        createParams.leftMargin = Ui.dp(host, 8);
        row.addView(create, createParams);
        card.addView(row);
        dialog.show();
    }
}
