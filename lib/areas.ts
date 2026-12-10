export const demoProperty = { slug: "demo-hotel", name: "Demo Hotel" };

export const areas = [
  { key: "stay", href: "/stay/demo-hotel", label: "Guest stay", title: "Make yourself at home.", description: "A mobile space for guests to find hotel information and get help during their stay.", sections: ["Guest requests", "Hotel information", "Stay details"], icon: "stay" },
  { key: "staff", href: "/staff", label: "Staff workspace", title: "Staff workspace", description: "A shared space for hotel teams to manage guest requests and daily tasks.", sections: ["Guest requests", "Department tasks", "Room status"], icon: "staff" },
  { key: "dashboard", href: "/dashboard", label: "Hotel dashboard", title: "Hotel dashboard", description: "A workspace for property managers to configure their hotel and review operations.", sections: ["Property settings", "Team access", "Operations overview"], icon: "dashboard" },
  { key: "platform", href: "/platform", label: "Platform admin", title: "Platform admin", description: "A workspace for Oryntel operators to manage properties and onboarding.", sections: ["Properties", "Onboarding", "Platform access"], icon: "platform" },
] as const;
