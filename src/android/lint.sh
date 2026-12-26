#!/usr/bin/env bash
# Android's lint, which Kotlin Toolchain can't run itself yet. Needs a debug build first.
set -euo pipefail
cd "$(dirname "$0")"

sdk=${ANDROID_HOME:-$HOME/Android/Sdk}
cache=${XDG_CACHE_HOME:-$HOME/.cache}/JetBrains/Kotlin/.m2.cache
built=build/tasks/_android_buildAndroidDebug/gradle-project/build/_kotlin-toolchain-android-root-app/intermediates
manifest=$built/merged_manifest/debug/processDebugMainManifest/AndroidManifest.xml
[[ -f $manifest ]] || { echo "Run ./kotlin build first" >&2; exit 1; }

# "group:name:1.0 -> 1.1" in the dependency tree means 1.1 is used
libraries=$(./kotlin show dependencies --scope=compile |
	sed -nE 's/^[│ ├╰─]*([A-Za-z][^: ]*):([^: ]+):([^: ]+)( -> ([^ ]+))?( \(\*\))?$/\1 \2 \3 \5/p' | sort -u |
	while read -r group name version used; do
		file=$cache/${group//.//}/$name/${used:-$version}/$name-${used:-$version}
		if [[ -f $file.aar ]]; then
			echo "<aar file=\"$file.aar\" />"
		elif [[ -f $file.jar ]]; then
			echo "<classpath jar=\"$file.jar\" />"
		fi
	done)
[[ -n $libraries ]] || { echo "Couldn't find the app's libraries in $cache" >&2; exit 1; }

cat > build/lint.xml <<XML
<project>
	<root dir="$PWD" />
	<sdk dir="$sdk" />
	<module name="android" android="true" library="false" desugar="full">
		<manifest file="src/AndroidManifest.xml" />
		<merged-manifest file="$manifest" />
		$(printf '<src file="%s" />\n' "$PWD"/src/*.kt)
		$(find res -type f -printf '<resource file="%p" />\n')
		$libraries
	</module>
</project>
XML
"$sdk/cmdline-tools/latest/bin/lint" --project build/lint.xml --quiet --exitcode -Werror --config lint.xml "$@" \
	2> >(grep -vE 'sun.misc.Unsafe|com.intellij|does not appear to be in the right' >&2)
