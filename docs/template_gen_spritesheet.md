Using the provided reference image strictly as the character design reference, create a production-ready 2D game character sprite sheet containing exactly 4 full-body animation frames.

**1. Strict Grid & Layout**
- Fixed uniform grid: **4 columns × 1 row**.
- Target canvas: **4096 × 1024 px**, with four identical **1024 × 1024 px** square cells.
- Each character must remain entirely inside its own cell, including hair, horns, ears, limbs, belt and tail.
- Maintain at least 10% transparent inner padding on all sides of each cell.
- Never allow any body part to cross cell boundaries.
- Use the same character scale in every frame. Do not independently resize poses to fill their cells.
- The sheet must support automatic slicing into four equal cells without manual cropping or repositioning.

**2. Character Consistency**
- Preserve the exact original character design, facial features, hairstyle, horns, ears, earpiece, eyes, uniform, belt, shoes, tail, colors and chibi proportions.
- Maintain identical head size, body proportions, limb lengths, outline thickness and soft cel-shaded anime style.
- Consistent orthographic 3/4 view facing right, without perspective distortion.

**3. Animation Alignment & Anti-Jitter**
- Use a fixed horizontal root position at exactly 50% of each cell's width.
- Use a shared ground baseline at 85% of each cell's height.
- Use the same fixed ground-relative pivot at (50%, 85%) in every cell.
- Maintain consistent anatomical scale and stable torso, pelvis and head alignment, allowing only intentional movement required by each pose.
- Do not center characters independently based on their visible bounding boxes.
- Frames must maintain ground contact with the shared baseline.
- Prevent unintended horizontal drift, vertical jitter, scale fluctuation and position snapping during animation playback.

**4. Exact Animation Frames — Left to Right**
1. **Idle:** Relaxed standing pose, arms naturally at sides, both feet planted on the baseline.
2. **Walk A:** Left leg forward, right leg backward, right arm forward, left arm backward.
3. **Walk B:** Right leg forward, left leg backward, left arm forward, right arm backward. Must be anatomically opposite to Frame 2, not a duplicate or near-duplicate.
4. **Jump:** Character lifted vertically above the baseline, both knees bent, both arms raised, hair and belt ends naturally trailing downward. Maintain the same character scale and horizontal root position.

**5. Output Constraints**
- Transparent PNG RGBA background preferred. If unavailable, use solid chroma green (#00FF00) without color spill or reflections.
- Uniform flat lighting across all frames.
- No ground shadows, cast shadows, grid lines, borders, text, numbers, labels, watermarks or extra objects.
- Do not reproduce any grid, labels or checkerboard background from the reference image.

**CRITICAL:** Prioritize uniform cell geometry, safe padding, consistent anatomical scale, fixed root alignment and animation stability over decorative details. All four frames must be suitable for direct equal-grid slicing and sequential animation playback without manual repositioning.