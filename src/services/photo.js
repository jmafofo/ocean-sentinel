import * as ImageManipulator from 'expo-image-manipulator';

/**
 * Phone cameras take 12–200 MP photos. Shown at full size, Android refuses to
 * draw them ("bitmap too large") and the screen stays white. A 1600 px copy is
 * plenty for identification and safe to display.
 */
export async function shrinkPhoto(uri) {
  const out = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: 1600 } }], {
    compress: 0.85, format: ImageManipulator.SaveFormat.JPEG,
  });
  return out.uri;
}
