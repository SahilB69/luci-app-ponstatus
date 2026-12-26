include $(TOPDIR)/rules.mk

PKG_VERSION:=1.2.0
PKG_RELEASE:=1
PKG_LICENSE:=Apache-2.0

LUCI_TITLE:=PON module status for ZTE and GX Earth 2022 ONTs (Rx/Tx power, temperature, voltage, bias)
LUCI_DESCRIPTION:=Live optical module readings from ZTE (opticaltst) or GX Earth 2022 / Realtek (diag) ONTs, read over telnet.
LUCI_DEPENDS:=+luci-base +rpcd
LUCI_PKGARCH:=all

# Preserve router-specific ONT credentials and connection settings on upgrades.
define Package/luci-app-ponstatus/conffiles
/etc/config/ponstatus
endef

# Secure config permissions, clear LuCI caches, and register the rpcd ubus object.
define Package/luci-app-ponstatus/postinst
#!/bin/sh
if [ -z "${IPKG_INSTROOT}" ]; then
	[ -f /etc/config/ponstatus ] && chmod 600 /etc/config/ponstatus
	rm -rf /tmp/luci-indexcache* /tmp/luci-modulecache /tmp/ponstatus
	[ -x /etc/init.d/rpcd ] && /etc/init.d/rpcd restart
fi
exit 0
endef

define Package/luci-app-ponstatus/postrm
#!/bin/sh
if [ -z "${IPKG_INSTROOT}" ]; then
	rm -rf /tmp/luci-indexcache* /tmp/luci-modulecache /tmp/ponstatus
	[ -x /etc/init.d/rpcd ] && /etc/init.d/rpcd restart
fi
exit 0
endef

include $(TOPDIR)/feeds/luci/luci.mk

# call BuildPackage - OpenWrt buildroot signature
