package com.onzeheure.app;

import android.app.Activity;
import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewOutlineProvider;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

/** Petites briques d'interface partagées par tous les écrans (thème sombre). */
final class Ui {

    static int BG = 0xFF000000;
    static int SURFACE = 0xFF121212;
    static int RAISED = 0xFF1C1C1C;
    static int LINE = 0xFF2A2A2A;
    static int TEXT = 0xFFFFFFFF;
    static int MUTED = 0xFFB3B3B3;
    static int FAINT = 0xFF7D7D7D;
    static int ACCENT = 0xFF1ED760;
    static int ACCENT_SOFT = 0xFF16281C;
    static int ACCENT_TINT = 0xFF1B2420;
    static int ACCENT_INK = 0xFF04170A;
    static final int DANGER = 0xFFE5484D;
    static final int OK = 0xFF3DD68C;
    static final int WARN = 0xFFF5A524;

    private Ui() {
    }

    /**
     * Applique les deux couleurs du thème personnel et en déduit toutes les
     * nuances (surfaces, traits, texte) pour rester lisible sur fond clair ou sombre.
     */
    static void theme(int accent, int background) {
        ACCENT = accent;
        BG = background;
        boolean light = luminance(background) > 0.5f;
        int towards = light ? 0xFF000000 : 0xFFFFFFFF;
        ACCENT_INK = luminance(accent) > 0.35f ? 0xFF0B0B0B : 0xFFFFFFFF;
        ACCENT_SOFT = mix(background, accent, 0.16f);
        ACCENT_TINT = mix(background, accent, 0.12f);
        SURFACE = mix(background, towards, 0.07f);
        RAISED = mix(background, towards, 0.11f);
        LINE = mix(background, towards, 0.16f);
        TEXT = light ? 0xFF0B0B0B : 0xFFFFFFFF;
        MUTED = light ? 0xFF4A4A4A : 0xFFB3B3B3;
        FAINT = light ? 0xFF6B6B6B : 0xFF7D7D7D;
    }

    /** Mélange deux couleurs opaques (ratio 0 = base, 1 = cible). */
    static int mix(int base, int target, float ratio) {
        float inverse = 1f - ratio;
        int red = Math.round(((base >> 16) & 0xFF) * inverse + ((target >> 16) & 0xFF) * ratio);
        int green = Math.round(((base >> 8) & 0xFF) * inverse + ((target >> 8) & 0xFF) * ratio);
        int blue = Math.round((base & 0xFF) * inverse + (target & 0xFF) * ratio);
        return 0xFF000000 | (red << 16) | (green << 8) | blue;
    }

    /** Luminance relative (0 = noir, 1 = blanc). */
    static float luminance(int color) {
        double red = linear(((color >> 16) & 0xFF) / 255.0);
        double green = linear(((color >> 8) & 0xFF) / 255.0);
        double blue = linear((color & 0xFF) / 255.0);
        return (float) (0.2126 * red + 0.7152 * green + 0.0722 * blue);
    }

    private static double linear(double channel) {
        return channel <= 0.03928 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
    }

    static int dp(Context context, float value) {
        return Math.round(value * context.getResources().getDisplayMetrics().density);
    }

    static float dpF(Context context, float value) {
        return value * context.getResources().getDisplayMetrics().density;
    }

    static TextView text(Context context, CharSequence value, float sizeSp, int color, boolean medium) {
        TextView view = new TextView(context);
        view.setText(value);
        view.setTextSize(TypedValue.COMPLEX_UNIT_SP, sizeSp);
        view.setTextColor(color);
        view.setTypeface(Typeface.create(medium ? "sans-serif-medium" : "sans-serif", Typeface.NORMAL));
        view.setLineSpacing(dp(context, 2), 1f);
        return view;
    }

    static TextView title(Context context, CharSequence value) {
        TextView view = text(context, value, 24, TEXT, true);
        view.setLetterSpacing(-0.02f);
        return view;
    }

    static TextView label(Context context, CharSequence value) {
        TextView view = text(context, value, 11, FAINT, true);
        view.setAllCaps(true);
        view.setLetterSpacing(0.12f);
        return view;
    }

    static View spacer(Context context, int heightDp) {
        View view = new View(context);
        view.setLayoutParams(new LinearLayout.LayoutParams(1, dp(context, heightDp)));
        return view;
    }

    static View divider(Context context) {
        View view = new View(context);
        view.setBackgroundColor(LINE);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, Math.max(1, dp(context, 0.7f)));
        view.setLayoutParams(params);
        return view;
    }

    static GradientDrawable shape(int color, float radiusDp, Context context) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(color);
        drawable.setCornerRadius(dpF(context, radiusDp));
        return drawable;
    }

    static Drawable ripple(int color, float radiusDp, Context context) {
        GradientDrawable content = shape(color, radiusDp, context);
        GradientDrawable mask = shape(Color.WHITE, radiusDp, context);
        return new RippleDrawable(ColorStateList.valueOf(0x33FFFFFF), content, mask);
    }

    static ImageView icon(Context context, int drawable, int sizeDp, int tint) {
        ImageView view = new ImageView(context);
        view.setImageResource(drawable);
        view.setScaleType(ImageView.ScaleType.FIT_CENTER);
        view.setImageTintList(ColorStateList.valueOf(tint));
        view.setLayoutParams(new LinearLayout.LayoutParams(dp(context, sizeDp), dp(context, sizeDp)));
        return view;
    }

    static ImageView icon(Context context, int drawable, int sizeDp) {
        return icon(context, drawable, sizeDp, TEXT);
    }

    static View iconButton(Context context, int drawable, int tint, int sizeDp, View.OnClickListener listener) {
        FrameLayout frame = new FrameLayout(context);
        int size = dp(context, sizeDp + 16);
        frame.setLayoutParams(new LinearLayout.LayoutParams(size, size));
        frame.setBackground(ripple(0x00000000, 999, context));
        frame.addView(icon(context, drawable, sizeDp, tint), new FrameLayout.LayoutParams(
                dp(context, sizeDp), dp(context, sizeDp), Gravity.CENTER));
        frame.setOnClickListener(listener);
        frame.setClickable(true);
        frame.setFocusable(true);
        return frame;
    }

    static TextView primaryButton(Context context, String value, View.OnClickListener listener) {
        TextView button = text(context, value, 14, ACCENT_INK, true);
        button.setGravity(Gravity.CENTER);
        button.setPadding(dp(context, 20), dp(context, 11), dp(context, 20), dp(context, 11));
        button.setBackground(ripple(ACCENT, 999, context));
        button.setOnClickListener(listener);
        button.setClickable(true);
        button.setFocusable(true);
        return button;
    }

    static TextView secondaryButton(Context context, String value, View.OnClickListener listener) {
        TextView button = text(context, value, 13, TEXT, true);
        button.setGravity(Gravity.CENTER);
        button.setPadding(dp(context, 16), dp(context, 10), dp(context, 16), dp(context, 10));
        GradientDrawable background = shape(RAISED, 999, context);
        background.setStroke(Math.max(1, dp(context, 0.8f)), LINE);
        button.setBackground(background);
        button.setOnClickListener(listener);
        button.setClickable(true);
        button.setFocusable(true);
        return button;
    }

    static TextView ghostButton(Context context, String value, View.OnClickListener listener) {
        TextView button = text(context, value, 13, MUTED, false);
        button.setGravity(Gravity.CENTER);
        button.setPadding(dp(context, 10), dp(context, 8), dp(context, 10), dp(context, 8));
        button.setBackground(ripple(0x00000000, 999, context));
        button.setOnClickListener(listener);
        button.setClickable(true);
        button.setFocusable(true);
        return button;
    }

    static TextView badge(Context context, String value, int color, int background) {
        TextView badge = text(context, value, 10.5f, color, true);
        badge.setPadding(dp(context, 8), dp(context, 3), dp(context, 8), dp(context, 3));
        badge.setBackground(shape(background, 999, context));
        return badge;
    }

    static View card(Context context, View content) {
        LinearLayout wrapper = new LinearLayout(context);
        wrapper.setOrientation(LinearLayout.VERTICAL);
        wrapper.setBackground(shape(SURFACE, 14, context));
        wrapper.setPadding(dp(context, 16), dp(context, 16), dp(context, 16), dp(context, 16));
        wrapper.addView(content);
        return wrapper;
    }

    static LinearLayout sectionHeader(Context context, String value, String actionLabel, View.OnClickListener action) {
        LinearLayout row = new LinearLayout(context);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);

        TextView heading = text(context, value, 17, TEXT, true);
        row.addView(heading, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        if (actionLabel != null && action != null) {
            TextView link = text(context, actionLabel, 12, MUTED, true);
            link.setPadding(dp(context, 8), dp(context, 4), 0, dp(context, 4));
            link.setOnClickListener(action);
            row.addView(link);
        }
        return row;
    }

    static ProgressBar progress(Context context) {
        ProgressBar bar = new ProgressBar(context);
        bar.setIndeterminate(true);
        bar.setIndeterminateTintList(ColorStateList.valueOf(ACCENT));
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(dp(context, 26), dp(context, 26));
        params.gravity = Gravity.CENTER_HORIZONTAL;
        bar.setLayoutParams(params);
        return bar;
    }

    static View loading(Context context, String message) {
        LinearLayout box = new LinearLayout(context);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setPadding(0, dp(context, 48), 0, dp(context, 48));
        box.addView(progress(context));
        TextView label = text(context, message, 13, MUTED, false);
        label.setPadding(0, dp(context, 12), 0, 0);
        label.setGravity(Gravity.CENTER);
        box.addView(label);
        return box;
    }

    static LinearLayout empty(Context context, int drawable, String heading, String body) {
        LinearLayout box = new LinearLayout(context);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER_HORIZONTAL);
        box.setPadding(dp(context, 24), dp(context, 44), dp(context, 24), dp(context, 44));
        box.addView(icon(context, drawable, 30, FAINT));
        TextView title = text(context, heading, 15, TEXT, true);
        title.setGravity(Gravity.CENTER);
        title.setPadding(0, dp(context, 12), 0, 0);
        box.addView(title);
        if (body != null) {
            TextView text = text(context, body, 13, MUTED, false);
            text.setGravity(Gravity.CENTER);
            text.setPadding(0, dp(context, 6), 0, 0);
            box.addView(text);
        }
        return box;
    }

    static String initials(String value) {
        String clean = value == null ? "" : value.trim();
        if (clean.isEmpty()) return "11";
        String[] parts = clean.split("\\s+");
        if (parts.length == 1) return parts[0].substring(0, Math.min(2, parts[0].length())).toUpperCase();
        return (parts[0].substring(0, 1) + parts[parts.length - 1].substring(0, 1)).toUpperCase();
    }

    /**
     * Pochette carrée : image distante si disponible, sinon initiales sur fond
     * contrasté. Les coins sont arrondis via un contour de vue.
     */
    static View art(Context context, String coverId, String label, int sizeDp, float radiusDp) {
        FrameLayout frame = new FrameLayout(context);
        GradientDrawable background = shape(RAISED, radiusDp, context);
        frame.setBackground(background);
        frame.setClipToOutline(true);
        frame.setOutlineProvider(ViewOutlineProvider.BACKGROUND);

        final TextView letter = text(context, initials(label), Math.max(10, sizeDp / 4f), FAINT, true);
        letter.setGravity(Gravity.CENTER);
        frame.addView(letter, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        if (coverId != null && !coverId.isEmpty()) {
            final ImageView image = new ImageView(context);
            image.setScaleType(ImageView.ScaleType.CENTER_CROP);
            image.setVisibility(View.INVISIBLE);
            image.setTag(coverId);
            frame.addView(image, new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            loadArt(coverId, image, letter, 0);
        }

        int size = dp(context, sizeDp);
        frame.setLayoutParams(new LinearLayout.LayoutParams(size, size));
        return frame;
    }

    /** Charge la pochette ; en cas d'échec réseau passager, retente avant de s'en tenir aux initiales. */
    private static void loadArt(final String coverId, final ImageView image, final TextView letter,
                                final int attempt) {
        Api.cover(coverId, new Api.CoverCallback() {
            @Override
            public void onCover(android.graphics.Bitmap bitmap) {
                if (!coverId.equals(image.getTag())) return;
                if (bitmap != null) {
                    image.setImageBitmap(bitmap);
                    image.setVisibility(View.VISIBLE);
                    letter.setVisibility(View.GONE);
                    return;
                }
                if (attempt < 2) {
                    image.postDelayed(new Runnable() {
                        @Override
                        public void run() {
                            loadArt(coverId, image, letter, attempt + 1);
                        }
                    }, 1500L * (attempt + 1));
                }
            }
        });
    }

    static View artFor(Context context, Library.Track track, int sizeDp, float radiusDp) {
        return art(context, track == null ? null : track.coverKey(),
                track == null ? "11" : track.title, sizeDp, radiusDp);
    }

    static View artFor(Context context, Library.Album album, int sizeDp, float radiusDp) {
        return art(context, album == null ? null : album.coverKey(),
                album == null ? "11" : album.title, sizeDp, radiusDp);
    }

    static View artFor(Context context, Library.Artist artist, int sizeDp, float radiusDp) {
        return art(context, artist == null ? null : artist.coverKey(),
                artist == null ? "11" : artist.name, sizeDp, radiusDp);
    }

    static String time(long seconds) {
        if (seconds <= 0) return "0:00";
        long total = seconds;
        long hours = total / 3600;
        long minutes = (total % 3600) / 60;
        long rest = total % 60;
        if (hours > 0) return String.format(java.util.Locale.FRANCE, "%d:%02d:%02d", hours, minutes, rest);
        return String.format(java.util.Locale.FRANCE, "%d:%02d", minutes, rest);
    }

    static String timeMs(int millis) {
        return time(Math.max(0, millis / 1000));
    }

    static String plural(int count, String singular, String plural) {
        return count + " " + (count > 1 ? plural : singular);
    }

    static String ellipsize(String value, int max) {
        if (value == null) return "";
        return value.length() <= max ? value : value.substring(0, max - 1) + "…";
    }

    static void toast(Context context, String message) {
        Toast.makeText(context, message, Toast.LENGTH_SHORT).show();
    }

    static void fitsSystemWindows(View root) {
        root.setFitsSystemWindows(true);
    }

    static int statusBarHeight(Context context) {
        int id = context.getResources().getIdentifier("status_bar_height", "dimen", "android");
        return id > 0 ? context.getResources().getDimensionPixelSize(id) : dp(context, 24);
    }

    static TextView value(Context context, String text) {
        return Ui.text(context, text, 13, MUTED, false);
    }

    static LinearLayout horizontal(Context context) {
        LinearLayout row = new LinearLayout(context);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        return row;
    }

    static LinearLayout vertical(Context context) {
        LinearLayout column = new LinearLayout(context);
        column.setOrientation(LinearLayout.VERTICAL);
        return column;
    }

    static View field(Context context, String hint, boolean password) {
        android.widget.EditText input = new android.widget.EditText(context);
        input.setHint(hint);
        input.setHintTextColor(FAINT);
        input.setTextColor(TEXT);
        input.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        input.setSingleLine(true);
        if (password) {
            input.setInputType(android.text.InputType.TYPE_CLASS_TEXT
                    | android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD);
        }
        // setInputType remet la police par défaut : la nôtre est appliquée après.
        input.setTypeface(Typeface.create("sans-serif", Typeface.NORMAL));
        input.setLetterSpacing(0f);
        GradientDrawable background = shape(RAISED, 10, context);
        background.setStroke(Math.max(1, dp(context, 0.8f)), LINE);
        input.setBackground(background);
        input.setPadding(dp(context, 13), dp(context, 11), dp(context, 13), dp(context, 11));
        input.setLayoutParams(new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        return input;
    }

    static android.widget.EditText edit(Context context, String hint) {
        return (android.widget.EditText) field(context, hint, false);
    }

    static android.widget.EditText password(Context context, String hint) {
        return (android.widget.EditText) field(context, hint, true);
    }

    static String textOf(android.widget.EditText input) {
        return input.getText() == null ? "" : input.getText().toString().trim();
    }

    static Activity activity(Context context) {
        return context instanceof Activity ? (Activity) context : null;
    }

    static LinearLayout.LayoutParams full() {
        return new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
    }

    static LinearLayout.LayoutParams weighted(float weight) {
        return new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, weight);
    }

    static void setMargins(View view, int left, int top, int right, int bottom) {
        ViewGroup.LayoutParams params = view.getLayoutParams();
        if (params instanceof ViewGroup.MarginLayoutParams) {
            ((ViewGroup.MarginLayoutParams) params).setMargins(left, top, right, bottom);
            view.setLayoutParams(params);
        }
    }

    static void bindHint(TextView hint, TextView input) {
        if (TextUtils.isEmpty(input.getText())) hint.setVisibility(View.VISIBLE);
    }
}
