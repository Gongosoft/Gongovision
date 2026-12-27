<script setup lang="ts">
import UIDialog from '@/components/ui/UIDialog.vue';
import UIHeading from '@/components/ui/UIHeading.vue';

const open = defineModel<boolean>('open', { default: false });
</script>

<template>
	<UIDialog v-model:open="open" title="Digital Millennium Copyright Act" full>
		<article>
			<UIHeading :level="3">Notification of Infringement</UIHeading>
			<p>
				It is our policy to respond to clear notices of alleged copyright infringement that comply with the
				Digital Millennium Copyright Act. If you are a copyright owner or an agent thereof, and you believe that
				any content hosted on our web site (gongo.tv) infringes your copyrights, then you may submit a
				notification pursuant to the Digital Millennium Copyright Act ("DMCA") by providing gongo.tv with the
				following information in writing (please consult your legal counsel or see 17 U.S.C. Section 512(c)(3)
				to confirm these requirements):
			</p>
			<ul>
				<li>
					A physical or electronic signature of a person authorized to act on behalf of the owner of an
					exclusive right that is allegedly infringed.
				</li>
				<li>
					Identification of the copyrighted work claimed to have been infringed, or, if multiple copyrighted
					works on the gongo.tv web site are covered by a single notification, a representative list of such
					works at that site.
				</li>
				<li>
					Identification of the material that is claimed to be infringing or to be the subject of infringing
					activity and that is to be removed or access to which is to be disabled, and information reasonably
					sufficient to permit gongo.tv to locate the material. Providing a broadcaster's feed and the time on
					such feed at which you believe there has been an infringement is the best way to help us locate
					content quickly.
				</li>
				<li>
					Information reasonably sufficient to permit gongo.tv to contact you, such as an address, telephone
					number, and, if available, an electronic mail address at which you may be contacted.
				</li>
				<li>
					A statement that you have a good faith belief that use of the material in the manner complained of
					is not authorized by the copyright owner, its agent, or the law.
				</li>
				<li>
					A statement that the information in the notification is accurate, and under penalty of perjury, that
					you are authorized to act on behalf of the owner of an exclusive right that is allegedly infringed.
				</li>
			</ul>
			<p>
				Please note that under Section 512(f) of the DMCA, any person who knowingly materially misrepresents
				that material or activity is infringing may be subject to liability.
			</p>
			<p>
				Please note that gongo.tv may, at our discretion, send a copy of such notices to a third-party for
				publication. As such, your letter (with personal information removed) may be forwarded to Lumen (<a
					href="https://lumendatabase.org"
					target="_blank"
					rel="noopener"
					>lumendatabase.org</a
				>) for publication.
			</p>

			<UIHeading :level="3">Counter-Notification</UIHeading>
			<p>
				If you elect to send us a counter notice, to be effective it must be a written communication that
				includes the following (please consult your legal counsel or see 17 U.S.C. Section 512(g)(3) to confirm
				these requirements):
			</p>
			<ul>
				<li>Your physical or electronic signature.</li>
				<li>
					Identification of the material that has been removed or to which access has been disabled and the
					location at which the material appeared before it was removed or access to it was disabled.
				</li>
				<li>
					A statement under penalty of perjury that you have a good faith belief that the material was removed
					or disabled as a result of mistake or misidentification of the material to be removed or disabled.
				</li>
				<li>
					The subscriber's name, address, and telephone number, and a statement that you consent to the
					jurisdiction of Federal District Court for the judicial district in which the address is located, or
					if your address is outside of the United States, for any judicial district in which gongo.tv may be
					found, and that you will accept service of process from the person who provided notification under
					subsection (c)(1)(C) or an agent of such person.
				</li>
			</ul>
			<p>
				Please note that under Section 512(f) of the Copyright Act, any person who knowingly materially
				misrepresents that material or activity was removed or disabled by mistake or misidentification may be
				subject to liability.
			</p>

			<UIHeading :level="3">Submission</UIHeading>
			<p>
				To submit notifications and counter-notifications of claimed infringement email:
				<a href="mailto:contact@gongo.tv?subject=DMCA">contact@gongo.tv</a> with the subject "DMCA"
			</p>
		</article>
	</UIDialog>
</template>

<style scoped>
article {
	box-sizing: border-box;
	line-height: 1.6;
	margin: 0 auto;
	max-width: 48rem;
	overflow-wrap: anywhere;
	padding: 1.5rem 1rem 2rem;
}

.ui-heading:not(:first-child) {
	margin-top: 2.5rem;
}

ul {
	padding-left: 1.5rem;
}

li {
	margin-bottom: 0.6rem;

	&::marker {
		color: var(--color-primary);
	}
}

a {
	color: var(--color-active);

	&:hover {
		color: var(--color-active-soft);
	}

	&:focus-visible {
		outline: 2px solid var(--color-accent);
		outline-offset: 2px;
	}
}
</style>
