package com.onzeheure.app;

import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.Outline;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewOutlineProvider;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.TextView;

/** Pastille ronde : initiales, remplacées par la photo de profil si elle existe. */
final class Avatar {

    private final FrameLayout box;
    private final TextView initials;
    private final ImageView photo;

    private Avatar(Activity activity, String name, int size) {
        box = new FrameLayout(activity);
        int px = Ui.dp(activity, size);

        initials = Ui.text(activity, Ui.initials(name), size <= 40 ? 12 : 20, Ui.TEXT, true);
        initials.setGravity(Gravity.CENTER);
        initials.setBackground(Ui.shape(Ui.RAISED, 999, activity));

        photo = new ImageView(activity);
        photo.setScaleType(ImageView.ScaleType.CENTER_CROP);
        photo.setVisibility(View.GONE);
        photo.setClipToOutline(true);
        photo.setOutlineProvider(new ViewOutlineProvider() {
            @Override
            public void getOutline(View view, Outline outline) {
                outline.setOval(0, 0, view.getWidth(), view.getHeight());
            }
        });

        box.addView(initials, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        box.addView(photo, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        box.setLayoutParams(new ViewGroup.LayoutParams(px, px));
    }

    static Avatar create(Activity activity, String name, int size) {
        return new Avatar(activity, name, size);
    }

    View view() {
        return box;
    }

    void setName(String name) {
        initials.setText(Ui.initials(name));
    }

    /** Affiche la photo, ou revient aux initiales quand bitmap vaut null. */
    void set(Bitmap bitmap) {
        if (bitmap == null) {
            photo.setImageDrawable(null);
            photo.setVisibility(View.GONE);
            initials.setVisibility(View.VISIBLE);
        } else {
            photo.setImageBitmap(bitmap);
            photo.setVisibility(View.VISIBLE);
            initials.setVisibility(View.GONE);
        }
    }
}
