package org.polyfrost.oneconfig.internal.ui.screens

import androidx.compose.foundation.Image
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.polyfrost.design.ui.components.CardBorder
import org.polyfrost.design.ui.components.EmptyState
import org.polyfrost.design.ui.components.ScrollContainer
import org.polyfrost.design.ui.components.SectionHeader
import org.polyfrost.design.ui.components.SectionHeaderDefaults
import org.polyfrost.design.ui.components.cardSurface
import org.polyfrost.design.ui.components.keyNavigable
import org.polyfrost.design.ui.internal.components.accentGradientFill
import org.polyfrost.design.ui.internal.components.rememberAccentBrandTint
import org.polyfrost.design.ui.internal.components.rememberSvgResourcePainter
import org.polyfrost.design.ui.internal.themes.LocalTheme
import org.polyfrost.design.ui.theme.PolyTheme
import org.polyfrost.oneconfig.api.ui.v1.components.PlayerHead
import org.polyfrost.oneconfig.internal.ui.components.Text
import org.polyfrost.oneconfig.internal.ui.components.translated
import org.polyfrost.oneconfig.internal.ui.search.searchMatches
import org.polyfrost.oneconfig.internal.ui.shell.PageGutter
import org.polyfrost.oneconfig.internal.ui.shell.pageSearchQuery
import java.util.UUID

// Lunarya: a Készítők oldalon csak a Lunarya készítői szerepelnek. A forrás GPL-3.0 alatt
// terjed; a szerzői jogi közlemények a forráskódban és a LICENSE fájlokban változatlanok.

private class Person(val name: String, private val roleKey: String, private val roleFallback: String) {
    val role: String get() = translated(roleKey, roleFallback)
    val id: UUID = UUID.nameUUIDFromBytes("OfflinePlayer:$name".toByteArray(Charsets.UTF_8))
}

private val people = listOf(
    Person("Imperiu4s", "oneconfig.credits.role.lunarya", "Lunarya"),
    Person("Noemi", "oneconfig.credits.role.lunarya", "Lunarya"),
)

@Composable
fun Credits() {
    val scrollState = rememberScrollState()
    val query = pageSearchQuery().trim().lowercase()
    val shownPeople = remember(query) { if (query.isEmpty()) people else people.filter { searchMatches("${it.name} ${it.role}", query) } }

    ScrollContainer(scrollState, Modifier.fillMaxSize(), gutter = PageGutter, fadingEdges = true) {
        Column(
            modifier = Modifier.fillMaxWidth().keyNavigable().focusable().padding(start = PageGutter, bottom = PageGutter),
        ) {
            if (query.isEmpty()) Masthead()
            if (shownPeople.isNotEmpty()) {
                GroupHeading(translated("oneconfig.credits.people", "People"))
                PeopleGrid(shownPeople)
            } else {
                Box(Modifier.fillMaxWidth().padding(top = 16.dp), contentAlignment = Alignment.Center) {
                    EmptyState(translated("oneconfig.credits.nomatch", "No credits match \"%s\"", query), icon = "search")
                }
            }
            if (query.isEmpty()) Legal()
        }
    }
}

@Composable
private fun Masthead() {
    val theme = LocalTheme.current
    Column(Modifier.padding(top = 8.dp, bottom = 6.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        rememberSvgResourcePainter(theme.logoPath)?.let { logo ->
            Image(
                painter = logo,
                contentDescription = null,
                colorFilter = rememberAccentBrandTint(theme.logoPath),
                modifier = Modifier.size(263.dp, 30.dp).accentGradientFill(),
            )
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(translated("oneconfig.credits.by", "by"), color = theme.textColorSecondary, fontSize = theme.typography.small.fontSize)
            Text("Imperiu4s & Noemi", color = theme.textColor, fontSize = theme.typography.small.fontSize)
        }
    }
}

@Composable
private fun GroupHeading(title: String) {
    SectionHeader(
        title,
        contentPadding = PaddingValues(top = 24.dp, bottom = 10.dp, start = 2.dp),
        textStyle = SectionHeaderDefaults.labelStyle,
        color = PolyTheme.current.textColor.copy(0.8f),
    )
}

@Composable
private fun PeopleGrid(people: List<Person>) {
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val fit = (maxWidth / 240.dp).toInt().coerceIn(1, 4)
        val columns = (fit downTo (fit - 1).coerceAtLeast(1)).firstOrNull { people.size % it == 0 } ?: fit
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            people.chunked(columns).forEach { row ->
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    row.forEach { PersonCard(it, Modifier.weight(1f)) }
                    repeat(columns - row.size) { Spacer(Modifier.weight(1f)) }
                }
            }
        }
    }
}

@Composable
private fun PersonCard(person: Person, modifier: Modifier) {
    val theme = LocalTheme.current
    Row(
        modifier
            .height(72.dp)
            .cardSurface(border = CardBorder.Solid)
            .padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        PlayerHead(person.id, 40.dp, Modifier, shape = theme.buttonShape)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(person.name, theme.typography.bodyMedium, color = theme.textColor, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(person.role, color = theme.textColorSecondary, fontSize = theme.typography.small.fontSize, lineHeight = 16.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
private fun Legal() {
    val theme = LocalTheme.current
    Text(
        translated(
            "oneconfig.credits.legal.lunarya",
            "Open-source software under the GPL-3.0 licence. Source code and copyright notices: github.com/Imperiu4s/lunarya",
        ),
        color = theme.textColorSecondary,
        fontSize = theme.typography.caption.fontSize,
        modifier = Modifier.padding(top = 28.dp),
    )
}
