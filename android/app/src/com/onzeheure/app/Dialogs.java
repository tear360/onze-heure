package com.onzeheure.app;

import android.app.Activity;
import android.app.Dialog;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.util.List;

/** Boîtes de dialogue maison : même thème sombre partout, sans style système. */
final class Dialogs {

    static final class Item {
        final int icon;
        final String label;
        final boolean danger;
        final Runnable action;

        Item(int icon, String label, boolean danger, Runnable action) {
            this.icon = icon;
            this.label = label;
            this.danger = danger;
            this.action = action;
        }
    }

    interface OnText {
        void onText(String value);
    }

    private Dialogs() {
    }

    static Dialog base(Activity activity, LinearLayout card) {
        Dialog dialog = new Dialog(activity, R.style.DialogTheme);
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);

        LinearLayout wrap = new LinearLayout(activity);
        wrap.setOrientation(LinearLayout.VERTICAL);
        int margin = Ui.dp(activity, 16);
        wrap.setPadding(margin, margin, margin, margin);
        wrap.addView(card);

        dialog.setContentView(wrap);
        Window window = dialog.getWindow();
        if (window != null) {
            window.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            window.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT);
        }
        return dialog;
    }

    static LinearLayout card(Activity activity) {
        LinearLayout card = new LinearLayout(activity);
        card.setOrientation(LinearLayout.VERTICAL);
        GradientDrawable background = Ui.shape(Ui.SURFACE, 16, activity);
        background.setStroke(Math.max(1, Ui.dp(activity, 0.8f)), Ui.LINE);
        card.setBackground(background);
        card.setPadding(Ui.dp(activity, 20), Ui.dp(activity, 18), Ui.dp(activity, 20), Ui.dp(activity, 12));
        return card;
    }

    private static void title(Activity activity, LinearLayout card, String value) {
        card.addView(Ui.text(activity, value, 16, Ui.TEXT, true));
    }

    private static LinearLayout actions(Activity activity) {
        LinearLayout row = Ui.horizontal(activity);
        row.setGravity(Gravity.END);
        row.setPadding(0, Ui.dp(activity, 14), 0, 0);
        return row;
    }

    private static TextView action(Activity activity, LinearLayout row, String label, boolean primary,
                                   boolean danger, final Dialog dialog, final Runnable callback) {
        final Runnable action = callback;
        View.OnClickListener listener = new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                dialog.dismiss();
                if (action != null) action.run();
            }
        };
        TextView button = primary ? Ui.primaryButton(activity, label, listener)
                : Ui.ghostButton(activity, label, listener);
        if (danger) button.setBackground(Ui.shape(Ui.DANGER, 999, activity));
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        params.leftMargin = Ui.dp(activity, 8);
        row.addView(button, params);
        return button;
    }

    static void message(Activity activity, String titleValue, String message) {
        LinearLayout card = card(activity);
        title(activity, card, titleValue);
        card.addView(Ui.spacer(activity, 8));
        card.addView(Ui.text(activity, message, 13.5f, Ui.MUTED, false));
        LinearLayout row = actions(activity);
        final Dialog[] holder = new Dialog[1];
        Dialog dialog = base(activity, card);
        holder[0] = dialog;
        TextView ok = Ui.ghostButton(activity, "OK", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                holder[0].dismiss();
            }
        });
        row.addView(ok);
        card.addView(row);
        dialog.show();
    }

    static void confirm(Activity activity, String titleValue, String message,
                        String confirmLabel, boolean danger, final Runnable onConfirm) {
        final LinearLayout card = card(activity);
        title(activity, card, titleValue);
        card.addView(Ui.spacer(activity, 8));
        card.addView(Ui.text(activity, message, 13.5f, Ui.MUTED, false));

        final LinearLayout row = actions(activity);
        final Dialog dialog = base(activity, card);
        action(activity, row, "Annuler", false, false, dialog, null);
        action(activity, row, confirmLabel, true, danger, dialog, onConfirm);
        card.addView(row);
        dialog.show();
    }

    static void prompt(Activity activity, String titleValue, String hint, String initial,
                       final boolean password, final OnText onText) {
        LinearLayout card = card(activity);
        title(activity, card, titleValue);
        card.addView(Ui.spacer(activity, 10));

        final EditText input = password ? Ui.password(activity, hint) : Ui.edit(activity, hint);
        if (initial != null) input.setText(initial);
        card.addView(input);

        final LinearLayout row = actions(activity);
        final Dialog dialog = base(activity, card);
        action(activity, row, "Annuler", false, false, dialog, null);
        action(activity, row, "Valider", true, false, dialog, new Runnable() {
            @Override
            public void run() {
                String value = Ui.textOf(input);
                if (value.isEmpty()) return;
                if (onText != null) onText.onText(value);
            }
        });
        card.addView(row);
        dialog.show();
        input.requestFocus();
    }

    static void menu(Activity activity, String titleValue, List<Item> items) {
        LinearLayout card = card(activity);
        if (titleValue != null) {
            title(activity, card, titleValue);
            card.addView(Ui.spacer(activity, 6));
        }

        final Dialog dialog = base(activity, card);
        ScrollView scroll = new ScrollView(activity);
        LinearLayout list = new LinearLayout(activity);
        list.setOrientation(LinearLayout.VERTICAL);
        scroll.addView(list);
        card.addView(scroll);

        for (final Item item : items) {
            LinearLayout itemRow = Ui.horizontal(activity);
            itemRow.setBackground(Ui.ripple(0x00000000, 10, activity));
            itemRow.setPadding(Ui.dp(activity, 8), Ui.dp(activity, 11),
                    Ui.dp(activity, 8), Ui.dp(activity, 11));
            itemRow.setClickable(true);
            if (item.icon != 0) {
                itemRow.addView(Ui.icon(activity, item.icon, 18, item.danger ? Ui.DANGER : Ui.MUTED));
            }
            TextView label = Ui.text(activity, item.label, 14, item.danger ? Ui.DANGER : Ui.TEXT, false);
            label.setPadding(Ui.dp(activity, item.icon != 0 ? 10 : 2), 0, 0, 0);
            itemRow.addView(label, new LinearLayout.LayoutParams(
                    0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
            itemRow.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    dialog.dismiss();
                    if (item.action != null) item.action.run();
                }
            });
            list.addView(itemRow);
        }

        card.addView(Ui.spacer(activity, 6));
        LinearLayout row = actions(activity);
        action(activity, row, "Fermer", false, false, dialog, null);
        card.addView(row);
        dialog.show();
    }
}
