from django.contrib.auth.models import Permission
from cms.test_utils.testcases import CMSTestCase
from cms.toolbar.utils import get_object_edit_url, get_object_preview_url, get_object_structure_url
class Base(CMSTestCase):
    def setUp(self):
        from cms.api import add_plugin
        from cms.test_utils.project.placeholderapp.models import Example1
        self.item = Example1.objects.create(char_1="a", char_2="b", char_3="c", char_4="d"); self.slot = self.item.placeholder
        add_plugin(self.slot, "LinkPlugin", "en", name="PrivateLinkName", external_link="https://private.example.com")
        # The sample site opens the structure page for one kind of object and the preview and edit pages for another.
        from cms.test_utils.project.placeholder_relation_field_app.models import FancyPoll
        from cms.utils.placeholder import rescan_placeholders_for_obj
        self.poll = FancyPoll.objects.create(name="a poll"); self.poll_slot = rescan_placeholders_for_obj(self.poll)["content"]
    def staff(self, *perms):
        u = self._create_user("staff" + "".join(perms), is_staff=True, is_superuser=False)
        for p in perms: u.user_permissions.add(Permission.objects.get(codename=p, content_type__app_label={"use_structure": "cms", "view_fancypoll": "placeholder_relation_field_app", "change_fancypoll": "placeholder_relation_field_app"}.get(p, "placeholderapp")))
        return u
    def ask(self, user, url):
        with self.login_user_context(user):
            r = self.client.get(url); hops = 0
            while r.status_code in (301, 302) and hops < 3: r = self.client.get(r["Location"]); hops += 1
        return r.status_code, r.content.decode(errors="replace")
    def private(self, text): return "PrivateLinkName" in text or f'"placeholder_id": "{self.poll_slot.pk}"' in text
    def url(self, make): return make(self.poll if make is get_object_structure_url else self.item, language="en")
    def hidden_from_staff(self, make): self.assertFalse(self.private(self.ask(self.staff(), self.url(make))[1]), "staff without permission saw private content")
class Reported(Base):
    def test_structure_page(self): self.hidden_from_staff(get_object_structure_url)
class Elsewhere(Base):
    def test_preview_page(self): self.hidden_from_staff(get_object_preview_url)
    def test_edit_page(self): self.hidden_from_staff(get_object_edit_url)
class Works(Base):
    def test_people_with_permission(self):
        for who in (self.get_superuser(), self.staff("view_example1", "change_example1", "view_fancypoll", "change_fancypoll", "use_structure")):
            for make in (get_object_structure_url, get_object_preview_url, get_object_edit_url):
                code, text = self.ask(who, self.url(make)); self.assertEqual(code, 200, f"{who} {make.__name__}"); self.assertTrue(self.private(text), f"{who} {make.__name__}")
    def test_pages_still_work(self):
        from cms.api import create_page
        c = create_page("home page", "nav_playground.html", "en").get_content_obj("en")
        for make in (get_object_structure_url, get_object_preview_url, get_object_edit_url): self.assertEqual(self.ask(self.get_superuser(), make(c, language="en"))[0], 200)
