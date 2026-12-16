#!/bin/sh
# Optional rebuild of texture inputs from the original scene exports.
set -eu
world="${1:?Provide the assets/world directory}"
dest="$(dirname "$0")/../assets"
convert_map(){
  magick "$world/$1" -filter Lanczos -resize "$2" -strip -sampling-factor 4:4:4 -quality "$3" "$dest/$4.jpg"
}
convert_map v8/ground-earth-diff.jpg 2048x2048 91 earth
convert_map v8/ground-earth-nor_gl.png 2048x2048 90 soil
convert_map material-realism/boulder-albedo-2k.jpg 1024x1024 89 stone
convert_map material-realism/boulder-normal-2k.webp 1024x1024 90 rock
convert_map v11/hearth/12-charred-bark/base-color.jpg 1024x1024 90 bark
convert_map v11/hearth/12-charred-bark/normal-opengl.png 1024x1024 90 fibre
convert_map v11/hearth/14-ash-coals/base-color.jpg 1024x1024 90 ash
convert_map v11/hearth/14-ash-coals/normal-opengl.png 1024x1024 90 slag
convert_map generated-woodland/mountain-face-imagegen-v3.png 1536x512 91 crag
cp "$world/sky/overcast-blue-hour-v1.jpg" "$dest/sky.jpg"
pack(){
  magick "$world/$1" "$world/$2" "$world/$3" -resize '1024x1024!' -colorspace Gray -combine -set colorspace sRGB -strip -sampling-factor 4:4:4 -quality 91 "$dest/$4.jpg"
}
pack v8/ground-earth-disp.png v8/ground-earth-rough.png material-realism/boulder-roughness-2k.webp terrain
pack v11/hearth/12-charred-bark/roughness.png v11/hearth/13-crack-emission/crack-emission-mask.png v11/hearth/14-ash-coals/roughness.jpg coals
